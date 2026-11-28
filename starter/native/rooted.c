#define _GNU_SOURCE

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <inttypes.h>
#include <limits.h>
#include <linux/openat2.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/types.h>
#include <unistd.h>
#ifndef PATH_MAX
#define PATH_MAX 4096
#endif
#ifndef NAME_MAX
#define NAME_MAX 255
#endif


#define CANOPY_MAX_PATH 4096U
#define MAX_READ_BYTES (1024U * 1024U)
#define MAX_LIST_ENTRIES 500U

#if defined(SYS_openat2) && defined(RESOLVE_BENEATH) && defined(RESOLVE_NO_MAGICLINKS) && defined(RESOLVE_NO_XDEV)
#define CANOPY_HAS_OPENAT2 1
#else
#define CANOPY_HAS_OPENAT2 0
#endif

typedef enum {
    ERR_INVALID_PATH,
    ERR_ROOTED_UNAVAILABLE,
    ERR_ROOT_CHANGED,
    ERR_OUTSIDE_ROOT,
    ERR_NOT_DIRECTORY,
    ERR_DIRECTORY_UNAVAILABLE,
    ERR_DIRECTORY_CHANGED,
    ERR_FILE_CHANGED,
    ERR_SPECIAL_FILE,
    ERR_INVALID_OPERATION,
} ErrorKind;

typedef struct {
    int fd;
    struct stat identity;
    const char *path;
} RootHandle;

typedef struct {
    char name[NAME_MAX + 1];
    int available;
} ListingEntry;

static const char *error_code(ErrorKind kind) {
    switch (kind) {
        case ERR_INVALID_PATH: return "invalid_path";
        case ERR_ROOTED_UNAVAILABLE: return "rooted_unavailable";
        case ERR_ROOT_CHANGED: return "root_changed";
        case ERR_OUTSIDE_ROOT: return "outside_root";
        case ERR_NOT_DIRECTORY: return "not_directory";
        case ERR_DIRECTORY_UNAVAILABLE: return "directory_unavailable";
        case ERR_DIRECTORY_CHANGED: return "directory_changed";
        case ERR_FILE_CHANGED: return "file_changed";
        case ERR_SPECIAL_FILE: return "special_file";
        case ERR_INVALID_OPERATION: return "invalid_operation";
    }
    return "directory_unavailable";
}

static const char *error_message(ErrorKind kind) {
    switch (kind) {
        case ERR_INVALID_PATH: return "The rooted path is invalid.";
        case ERR_ROOTED_UNAVAILABLE: return "The host cannot provide race-safe rooted filesystem access.";
        case ERR_ROOT_CHANGED: return "The approved root identity changed.";
        case ERR_OUTSIDE_ROOT: return "The requested path leaves the approved root.";
        case ERR_NOT_DIRECTORY: return "The selected path is not a directory.";
        case ERR_DIRECTORY_UNAVAILABLE: return "The directory is unavailable or cannot be read.";
        case ERR_DIRECTORY_CHANGED: return "The selected directory changed while it was inspected.";
        case ERR_FILE_CHANGED: return "The selected file changed while it was read.";
        case ERR_SPECIAL_FILE: return "Special files are not supported.";
        case ERR_INVALID_OPERATION: return "The rooted operation is invalid.";
    }
    return "The directory is unavailable or cannot be read.";
}

static int emit_error(ErrorKind kind) {
    printf("{\"ok\":false,\"code\":\"");
    fputs(error_code(kind), stdout);
    printf("\",\"message\":\"");
    fputs(error_message(kind), stdout);
    puts("\"}");
    return 1;
}

static int has_control(const char *value) {
    const unsigned char *cursor = (const unsigned char *)value;
    while (*cursor != '\0') {
        if (*cursor < 0x20U || *cursor == 0x7fU) return 1;
        cursor++;
    }
    return 0;
}

static int continuation(unsigned char value) {
    return value >= 0x80U && value <= 0xbfU;
}

static int valid_utf8(const char *value) {
    const unsigned char *cursor = (const unsigned char *)value;
    while (*cursor != '\0') {
        unsigned char first = *cursor++;
        if (first <= 0x7fU) continue;
        if (first >= 0xc2U && first <= 0xdfU) {
            if (strlen((const char *)cursor) < 1U || !continuation(cursor[0])) return 0;
            cursor += 1;
            continue;
        }
        if (first >= 0xe0U && first <= 0xefU) {
            unsigned char second = cursor[0];
            if (strlen((const char *)cursor) < 2U || !continuation(second) || !continuation(cursor[1])) return 0;
            if (first == 0xe0U && second < 0xa0U) return 0;
            if (first == 0xedU && second > 0x9fU) return 0;
            cursor += 2;
            continue;
        }
        if (first >= 0xf0U && first <= 0xf4U) {
            unsigned char second = cursor[0];
            if (strlen((const char *)cursor) < 3U || !continuation(second) || !continuation(cursor[1]) || !continuation(cursor[2])) return 0;
            if (first == 0xf0U && second < 0x90U) return 0;
            if (first == 0xf4U && second > 0x8fU) return 0;
            cursor += 3;
            continue;
        }
        return 0;
    }
    return 1;
}

static void emit_json_string(const char *value) {
    const unsigned char *cursor = (const unsigned char *)value;
    putchar('"');
    while (*cursor != '\0') {
        unsigned char character = *cursor++;
        switch (character) {
            case '"': fputs("\\\"", stdout); break;
            case '\\': fputs("\\\\", stdout); break;
            case '\b': fputs("\\b", stdout); break;
            case '\f': fputs("\\f", stdout); break;
            case '\n': fputs("\\n", stdout); break;
            case '\r': fputs("\\r", stdout); break;
            case '\t': fputs("\\t", stdout); break;
            default:
                if (character < 0x20U) printf("\\u%04x", character);
                else putchar((int)character);
                break;
        }
    }
    putchar('"');
}

static void emit_identity(const struct stat *identity) {
    printf("\"local:%" PRIuMAX ":%" PRIuMAX "\"", (uintmax_t)identity->st_dev, (uintmax_t)identity->st_ino);
}

static int valid_length(const char *value) {
    return strlen(value) > 0U && strlen(value) <= CANOPY_MAX_PATH;
}

static int validate_root_path(const char *value) {
    return valid_length(value) && value[0] == '/' && !has_control(value);
}

static int validate_relative_path(const char *value) {
    size_t length;
    const char *component;
    const char *cursor;

    if (!valid_length(value) || value[0] == '/' || strchr(value, '\\') != NULL || has_control(value)) return 0;
    length = strlen(value);
    component = value;
    cursor = value;
    while (cursor <= value + length) {
        if (*cursor == '/' || *cursor == '\0') {
            size_t component_length = (size_t)(cursor - component);
            if (component_length == 2U && component[0] == '.' && component[1] == '.') return 0;
            component = cursor + 1;
        }
        cursor++;
    }
    return 1;
}

static int parse_unsigned(const char *value, uintmax_t maximum, uintmax_t *result) {
    char *end = NULL;
    uintmax_t parsed;

    if (value[0] == '\0' || value[0] == '-') return 0;
    errno = 0;
    parsed = strtoumax(value, &end, 10);
    if (errno != 0 || end == value || *end != '\0' || parsed > maximum) return 0;
    *result = parsed;
    return 1;
}

static int parse_limit(const char *value, uintmax_t maximum, uintmax_t *result) {
    return parse_unsigned(value, maximum, result) && *result > 0U;
}

static int parse_identity(const char *device_value, const char *inode_value, uintmax_t *device, uintmax_t *inode) {
    return parse_unsigned(device_value, UINTMAX_MAX, device) && parse_unsigned(inode_value, UINTMAX_MAX, inode);
}

#if CANOPY_HAS_OPENAT2
static int open_confined(int directory_fd, const char *path, int flags, uint64_t resolve, ErrorKind *error) {
    struct open_how how;
    int descriptor;

    memset(&how, 0, sizeof(how));
    how.flags = (uint64_t)flags;
    how.resolve = resolve;
    descriptor = (int)syscall(SYS_openat2, directory_fd, path, &how, sizeof(how));
    if (descriptor >= 0) return descriptor;
    if (errno == ENOSYS || errno == EINVAL || errno == E2BIG) *error = ERR_ROOTED_UNAVAILABLE;
    else if (errno == EXDEV || errno == ELOOP) *error = ERR_OUTSIDE_ROOT;
    else if (errno == ENOTDIR) *error = ERR_NOT_DIRECTORY;
    else *error = ERR_DIRECTORY_UNAVAILABLE;
    return -1;
}
#else
static int open_confined(int directory_fd, const char *path, int flags, uint64_t resolve, ErrorKind *error) {
    (void)directory_fd;
    (void)path;
    (void)flags;
    (void)resolve;
    *error = ERR_ROOTED_UNAVAILABLE;
    return -1;
}
#endif


static ErrorKind open_root(const char *root_path, uintmax_t expected_device, uintmax_t expected_inode, RootHandle *root) {
    ErrorKind error = ERR_DIRECTORY_UNAVAILABLE;
    struct stat identity;
    int descriptor = open_confined(AT_FDCWD, root_path, O_RDONLY | O_DIRECTORY | O_CLOEXEC, RESOLVE_NO_MAGICLINKS, &error);

    if (descriptor < 0) return error;
    if (fstat(descriptor, &identity) < 0) {
        close(descriptor);
        return ERR_DIRECTORY_UNAVAILABLE;
    }
    if (!S_ISDIR(identity.st_mode)) {
        close(descriptor);
        return ERR_NOT_DIRECTORY;
    }
    if ((uintmax_t)identity.st_dev != expected_device || (uintmax_t)identity.st_ino != expected_inode) {
        close(descriptor);
        return ERR_ROOT_CHANGED;
    }
    root->fd = descriptor;
    root->identity = identity;
    root->path = root_path;
    return ERR_INVALID_OPERATION;
}

static ErrorKind reopen_root_for_check(const char *root_path, uintmax_t expected_device, uintmax_t expected_inode) {
    RootHandle root;
    ErrorKind error = open_root(root_path, expected_device, expected_inode, &root);
    if (error != ERR_INVALID_OPERATION) return error;
    if (close(root.fd) < 0) return ERR_DIRECTORY_UNAVAILABLE;
    return ERR_INVALID_OPERATION;
}

static ErrorKind verify_root_fd(const RootHandle *root) {
    struct stat current;
    if (fstat(root->fd, &current) < 0) return ERR_DIRECTORY_UNAVAILABLE;
    if ((uintmax_t)current.st_dev != (uintmax_t)root->identity.st_dev || (uintmax_t)current.st_ino != (uintmax_t)root->identity.st_ino) return ERR_ROOT_CHANGED;
    return ERR_INVALID_OPERATION;
}

static int open_beneath(const RootHandle *root, const char *relative_path, int flags, ErrorKind *error) {
    const uint64_t resolve = RESOLVE_BENEATH | RESOLVE_NO_MAGICLINKS | RESOLVE_NO_XDEV;
    int descriptor = open_confined(root->fd, relative_path, flags, resolve, error);
    if (descriptor >= 0 || errno != EXDEV) return descriptor;
    char working[CANOPY_MAX_PATH + 1U];
    size_t input_length = strlen(relative_path);
    if (input_length >= sizeof(working)) return -1;
    memcpy(working, relative_path, input_length + 1U);
    for (unsigned int links = 0; links < 40U; links++) {
        size_t length = strlen(working);
        int expanded = 0;
        for (size_t end = 1U; end <= length; end++) {
            if (end < length && working[end] != '/') continue;
            char prefix[CANOPY_MAX_PATH + 1U];
            memcpy(prefix, working, end);
            prefix[end] = '\0';
            int link_fd = open_confined(root->fd, prefix, O_PATH | O_NOFOLLOW | O_CLOEXEC, resolve, error);
            if (link_fd < 0) return -1;
            struct stat identity;
            if (fstat(link_fd, &identity) < 0) {
                close(link_fd);
                *error = ERR_DIRECTORY_UNAVAILABLE;
                return -1;
            }
            if (!S_ISLNK(identity.st_mode)) { close(link_fd); continue; }
            char target[CANOPY_MAX_PATH + 1U];
            ssize_t count = readlinkat(link_fd, "", target, sizeof(target) - 1U);
            close(link_fd);
            if (count < 0 || (size_t)count >= sizeof(target) - 1U) {
                *error = ERR_OUTSIDE_ROOT;
                return -1;
            }
            target[count] = '\0';
            char rewritten[CANOPY_MAX_PATH + 1U];
            int size;
            if (target[0] == '/') {
                size_t root_length = strlen(root->path);
                if (strncmp(target, root->path, root_length) != 0 || (target[root_length] != '/' && target[root_length] != '\0')) {
                    *error = ERR_OUTSIDE_ROOT;
                    return -1;
                }
                const char *inside = target + root_length;
                while (*inside == '/') inside++;
                if (*inside == '\0') inside = ".";
                size = snprintf(rewritten, sizeof(rewritten), "%s%s", inside, working + end);
            } else {
                const char *slash = strrchr(prefix, '/');
                size = slash ? snprintf(rewritten, sizeof(rewritten), "%.*s/%s%s", (int)(slash - prefix), prefix, target, working + end)
                             : snprintf(rewritten, sizeof(rewritten), "%s%s", target, working + end);
            }
            if (size < 0 || (size_t)size >= sizeof(rewritten)) { *error = ERR_OUTSIDE_ROOT; return -1; }
            memcpy(working, rewritten, (size_t)size + 1U);
            expanded = 1;
            break;
        }
        if (!expanded) { *error = ERR_OUTSIDE_ROOT; return -1; }
        descriptor = open_confined(root->fd, working, flags, resolve, error);
        if (descriptor >= 0 || errno != EXDEV) return descriptor;
    }
    *error = ERR_OUTSIDE_ROOT;
    return -1;
}

static ErrorKind open_directory_beneath(const RootHandle *root, const char *relative_path, int *descriptor, struct stat *identity) {
    ErrorKind error = ERR_DIRECTORY_UNAVAILABLE;
    int candidate = open_beneath(root, relative_path, O_RDONLY | O_DIRECTORY | O_CLOEXEC, &error);
    if (candidate < 0) return error == ERR_OUTSIDE_ROOT ? ERR_OUTSIDE_ROOT : error;
    if (fstat(candidate, identity) < 0) {
        close(candidate);
        return ERR_DIRECTORY_UNAVAILABLE;
    }
    if (!S_ISDIR(identity->st_mode)) {
        close(candidate);
        return ERR_NOT_DIRECTORY;
    }
    *descriptor = candidate;
    return ERR_INVALID_OPERATION;
}

static ErrorKind verify_directory_again(const RootHandle *root, const char *relative_path, const struct stat *expected) {
    int descriptor;
    struct stat current;
    ErrorKind error = open_directory_beneath(root, relative_path, &descriptor, &current);
    if (error != ERR_INVALID_OPERATION) return error == ERR_ROOT_CHANGED ? ERR_DIRECTORY_CHANGED : error;
    if ((uintmax_t)current.st_dev != (uintmax_t)expected->st_dev || (uintmax_t)current.st_ino != (uintmax_t)expected->st_ino) {
        close(descriptor);
        return ERR_DIRECTORY_CHANGED;
    }
    if (close(descriptor) < 0) return ERR_DIRECTORY_UNAVAILABLE;
    return ERR_INVALID_OPERATION;
}

static ErrorKind open_file_beneath(const RootHandle *root, const char *relative_path, int *descriptor, struct stat *identity) {
    ErrorKind error = ERR_DIRECTORY_UNAVAILABLE;
    int candidate = open_beneath(root, relative_path, O_RDONLY | O_NONBLOCK | O_CLOEXEC, &error);
    if (candidate < 0) return error;
    if (fstat(candidate, identity) < 0) {
        close(candidate);
        return ERR_DIRECTORY_UNAVAILABLE;
    }
    if (!S_ISREG(identity->st_mode)) {
        close(candidate);
        return ERR_SPECIAL_FILE;
    }
    *descriptor = candidate;
    return ERR_INVALID_OPERATION;
}

static ErrorKind verify_file_again(const RootHandle *root, const char *relative_path, const struct stat *expected) {
    int descriptor;
    struct stat current;
    ErrorKind error = open_file_beneath(root, relative_path, &descriptor, &current);
    if (error != ERR_INVALID_OPERATION) return error == ERR_SPECIAL_FILE ? ERR_FILE_CHANGED : error;
    if ((uintmax_t)current.st_dev != (uintmax_t)expected->st_dev || (uintmax_t)current.st_ino != (uintmax_t)expected->st_ino) {
        close(descriptor);
        return ERR_FILE_CHANGED;
    }
    if (close(descriptor) < 0) return ERR_DIRECTORY_UNAVAILABLE;
    return ERR_INVALID_OPERATION;
}

static ErrorKind inspect_root(const char *root_path) {
    char canonical_path[PATH_MAX];
    struct stat path_identity;
    struct stat descriptor_identity;
    ErrorKind error = ERR_DIRECTORY_UNAVAILABLE;
    int descriptor;

    if (realpath(root_path, canonical_path) == NULL) return ERR_DIRECTORY_UNAVAILABLE;
    if (!valid_utf8(canonical_path)) return ERR_DIRECTORY_UNAVAILABLE;
    if (stat(canonical_path, &path_identity) < 0 || !S_ISDIR(path_identity.st_mode)) return ERR_DIRECTORY_UNAVAILABLE;
    descriptor = open_confined(AT_FDCWD, canonical_path, O_RDONLY | O_DIRECTORY | O_CLOEXEC, RESOLVE_NO_MAGICLINKS, &error);
    if (descriptor < 0) return error;
    if (fstat(descriptor, &descriptor_identity) < 0) {
        close(descriptor);
        return ERR_DIRECTORY_UNAVAILABLE;
    }
    if (!S_ISDIR(descriptor_identity.st_mode)) {
        close(descriptor);
        return ERR_NOT_DIRECTORY;
    }
    if ((uintmax_t)descriptor_identity.st_dev != (uintmax_t)path_identity.st_dev || (uintmax_t)descriptor_identity.st_ino != (uintmax_t)path_identity.st_ino) {
        close(descriptor);
        return ERR_ROOT_CHANGED;
    }
    if (close(descriptor) < 0) return ERR_DIRECTORY_UNAVAILABLE;
    printf("{\"ok\":true,\"canonicalPath\":");
    emit_json_string(canonical_path);
    fputs(",\"directoryIdentity\":", stdout);
    emit_identity(&descriptor_identity);
    puts("}");
    return ERR_INVALID_OPERATION;
}

static ErrorKind inspect_directory(const char *root_path, uintmax_t expected_device, uintmax_t expected_inode, const char *relative_path) {
    RootHandle root;
    struct stat identity;
    int descriptor;
    ErrorKind error = open_root(root_path, expected_device, expected_inode, &root);

    if (error != ERR_INVALID_OPERATION) return error;
    error = verify_root_fd(&root);
    if (error != ERR_INVALID_OPERATION) {
        close(root.fd);
        return error;
    }
    error = open_directory_beneath(&root, relative_path, &descriptor, &identity);
    if (error != ERR_INVALID_OPERATION) {
        close(root.fd);
        return error;
    }
    error = verify_directory_again(&root, relative_path, &identity);
    if (error != ERR_INVALID_OPERATION) {
        close(descriptor);
        close(root.fd);
        return error;
    }
    error = verify_root_fd(&root);
    if (error == ERR_INVALID_OPERATION) error = reopen_root_for_check(root_path, expected_device, expected_inode);
    if (close(descriptor) < 0 && error == ERR_INVALID_OPERATION) error = ERR_DIRECTORY_UNAVAILABLE;
    if (close(root.fd) < 0 && error == ERR_INVALID_OPERATION) error = ERR_DIRECTORY_UNAVAILABLE;
    if (error != ERR_INVALID_OPERATION) return error;
    printf("{\"ok\":true,\"directoryIdentity\":");
    emit_identity(&identity);
    puts("}");
    return ERR_INVALID_OPERATION;
}

static ErrorKind list_directory(const char *root_path, uintmax_t expected_device, uintmax_t expected_inode, const char *relative_path, uintmax_t maximum) {
    RootHandle root;
    struct stat identity;
    ListingEntry entries[MAX_LIST_ENTRIES];
    size_t entry_count = 0U;
    size_t output_count = 0U;
    int descriptor;
    int truncated = 0;
    memset(entries, 0, sizeof(entries));
    DIR *directory = NULL;
    ErrorKind error = open_root(root_path, expected_device, expected_inode, &root);

    if (error != ERR_INVALID_OPERATION) return error;
    error = verify_root_fd(&root);
    if (error != ERR_INVALID_OPERATION) {
        close(root.fd);
        return error;
    }
    error = open_directory_beneath(&root, relative_path, &descriptor, &identity);
    if (error != ERR_INVALID_OPERATION) {
        close(root.fd);
        return error;
    }
    int iteration_descriptor = dup(descriptor);
    directory = fdopendir(iteration_descriptor);
    if (directory == NULL) {
        if (iteration_descriptor >= 0) close(iteration_descriptor);
        close(descriptor);
        close(root.fd);
        return ERR_DIRECTORY_UNAVAILABLE;
    }
    for (;;) {
        errno = 0;
        struct dirent *entry = readdir(directory);
        struct stat candidate_identity;
        int candidate_descriptor;
        size_t name_length;
        char candidate_path[CANOPY_MAX_PATH + NAME_MAX + 2U];

        if (entry == NULL) {
            if (errno != 0) {
                closedir(directory);
                close(descriptor);
                close(root.fd);
                return ERR_DIRECTORY_UNAVAILABLE;
            }
            break;
        }
        if (entry_count >= maximum) {
            truncated = 1;
            break;
        }
        entry_count++;
        if (entry->d_name[0] == '.') continue;
        name_length = strlen(entry->d_name);
        if (name_length == 0U || name_length > (size_t)NAME_MAX || !valid_utf8(entry->d_name)) continue;
        if (fstatat(descriptor, entry->d_name, &candidate_identity, AT_SYMLINK_NOFOLLOW) < 0) continue;
        if (!S_ISDIR(candidate_identity.st_mode) && !S_ISLNK(candidate_identity.st_mode)) continue;
        entries[entry_count - 1U].available = 0;
        if (strlen(relative_path) + 1U + name_length < sizeof(candidate_path)) {
            (void)snprintf(candidate_path, sizeof(candidate_path), "%s/%s", relative_path, entry->d_name);
            candidate_descriptor = open_beneath(&root, candidate_path, O_RDONLY | O_DIRECTORY | O_CLOEXEC, &error);
            if (candidate_descriptor >= 0) {
                struct stat opened_identity;
                if (fstat(candidate_descriptor, &opened_identity) == 0 && S_ISDIR(opened_identity.st_mode)) entries[entry_count - 1U].available = 1;
                close(candidate_descriptor);
            }
        }
        memcpy(entries[entry_count - 1U].name, entry->d_name, name_length + 1U);
    }
    if (closedir(directory) < 0) {
        close(descriptor);
        close(root.fd);
        return ERR_DIRECTORY_UNAVAILABLE;
    }
    error = verify_directory_again(&root, relative_path, &identity);
    if (error == ERR_INVALID_OPERATION) error = verify_root_fd(&root);
    if (error == ERR_INVALID_OPERATION) error = reopen_root_for_check(root_path, expected_device, expected_inode);
    if (close(descriptor) < 0 && error == ERR_INVALID_OPERATION) error = ERR_DIRECTORY_UNAVAILABLE;
    if (close(root.fd) < 0 && error == ERR_INVALID_OPERATION) error = ERR_DIRECTORY_UNAVAILABLE;
    if (error != ERR_INVALID_OPERATION) return error;
    printf("{\"ok\":true,\"directoryIdentity\":");
    emit_identity(&identity);
    fputs(",\"entries\":[", stdout);
    {
        size_t index;
        for (index = 0U; index < entry_count; index++) {
            if (entries[index].name[0] == '\0') continue;
            if (output_count > 0U) putchar(',');
            fputs("{\"name\":", stdout);
            emit_json_string(entries[index].name);
            printf(",\"available\":%s}", entries[index].available ? "true" : "false");
            output_count++;
        }
    }
    printf("],\"truncated\":%s}\n", truncated ? "true" : "false");
    return ERR_INVALID_OPERATION;
}

static char base64_character(unsigned int value) {
    static const char alphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    return alphabet[value & 0x3fU];
}

static void emit_base64(const unsigned char *data, size_t length) {
    size_t index = 0U;
    while (index + 2U < length) {
        unsigned int value = ((unsigned int)data[index] << 16U) | ((unsigned int)data[index + 1U] << 8U) | (unsigned int)data[index + 2U];
        putchar(base64_character(value >> 18U));
        putchar(base64_character(value >> 12U));
        putchar(base64_character(value >> 6U));
        putchar(base64_character(value));
        index += 3U;
    }
    if (index < length) {
        unsigned int value = (unsigned int)data[index] << 16U;
        putchar(base64_character(value >> 18U));
        if (index + 1U < length) {
            value |= (unsigned int)data[index + 1U] << 8U;
            putchar(base64_character(value >> 12U));
            putchar(base64_character(value >> 6U));
            putchar('=');
        } else {
            putchar(base64_character(value >> 12U));
            putchar('=');
            putchar('=');
        }
    }
}

static ErrorKind read_file(const char *root_path, uintmax_t expected_device, uintmax_t expected_inode, const char *relative_path, uintmax_t maximum) {
    RootHandle root;
    struct stat identity;
    unsigned char *data;
    size_t length = 0U;
    int descriptor;
    int truncated = 0;
    ErrorKind error = open_root(root_path, expected_device, expected_inode, &root);

    if (error != ERR_INVALID_OPERATION) return error;
    error = verify_root_fd(&root);
    if (error != ERR_INVALID_OPERATION) {
        close(root.fd);
        return error;
    }
    error = open_file_beneath(&root, relative_path, &descriptor, &identity);
    if (error != ERR_INVALID_OPERATION) {
        close(root.fd);
        return error;
    }
    data = (unsigned char *)malloc((size_t)maximum + 1U);
    if (data == NULL) {
        close(descriptor);
        close(root.fd);
        return ERR_DIRECTORY_UNAVAILABLE;
    }
    while (length <= (size_t)maximum) {
        ssize_t count = read(descriptor, data + length, (size_t)maximum + 1U - length);
        if (count < 0 && errno == EINTR) continue;
        if (count < 0) {
            free(data);
            close(descriptor);
            close(root.fd);
            return ERR_DIRECTORY_UNAVAILABLE;
        }
        if (count == 0) break;
        length += (size_t)count;
        if (length > (size_t)maximum) {
            truncated = 1;
            length = (size_t)maximum;
            break;
        }
    }
    error = verify_file_again(&root, relative_path, &identity);
    if (error == ERR_INVALID_OPERATION) error = verify_root_fd(&root);
    if (error == ERR_INVALID_OPERATION) error = reopen_root_for_check(root_path, expected_device, expected_inode);
    if (close(descriptor) < 0 && error == ERR_INVALID_OPERATION) error = ERR_DIRECTORY_UNAVAILABLE;
    if (close(root.fd) < 0 && error == ERR_INVALID_OPERATION) error = ERR_DIRECTORY_UNAVAILABLE;
    if (error != ERR_INVALID_OPERATION) {
        free(data);
        return error;
    }
    printf("{\"ok\":true,\"bytes\":%zu,\"truncated\":%s,\"data\":\"", length, truncated ? "true" : "false");
    emit_base64(data, length);
    puts("\"}");
    free(data);
    return ERR_INVALID_OPERATION;
}

static int command_inspect(int argc, char **argv) {
    uintmax_t expected_device;
    uintmax_t expected_inode;
    ErrorKind error;

    if (argc == 3) {
        error = inspect_root(argv[2]);
    } else if (argc == 6 && parse_identity(argv[3], argv[4], &expected_device, &expected_inode)) {
        if (!validate_relative_path(argv[5])) return emit_error(ERR_INVALID_PATH);
        error = inspect_directory(argv[2], expected_device, expected_inode, argv[5]);
    } else {
        return emit_error(ERR_INVALID_OPERATION);
    }
    return error == ERR_INVALID_OPERATION ? 0 : emit_error(error);
}

static int command_bounded(int argc, char **argv, int reading) {
    uintmax_t expected_device;
    uintmax_t expected_inode;
    uintmax_t maximum;
    ErrorKind error;

    if (argc != 7 || !parse_identity(argv[3], argv[4], &expected_device, &expected_inode) || !validate_relative_path(argv[5])) return emit_error(ERR_INVALID_OPERATION);
    if (!parse_limit(argv[6], reading ? MAX_READ_BYTES : MAX_LIST_ENTRIES, &maximum)) return emit_error(ERR_INVALID_OPERATION);
    error = reading
        ? read_file(argv[2], expected_device, expected_inode, argv[5], maximum)
        : list_directory(argv[2], expected_device, expected_inode, argv[5], maximum);
    return error == ERR_INVALID_OPERATION ? 0 : emit_error(error);
}

int main(int argc, char **argv) {
    if (argc < 2 || argv[1][0] == '\0') return emit_error(ERR_INVALID_OPERATION);
    if (strcmp(argv[1], "inspect") == 0) {
        if (argc >= 3 && !validate_root_path(argv[2])) return emit_error(ERR_INVALID_PATH);
        return command_inspect(argc, argv);
    }
    if ((strcmp(argv[1], "list") == 0 || strcmp(argv[1], "read") == 0) && argc >= 3 && validate_root_path(argv[2])) {
        return command_bounded(argc, argv, strcmp(argv[1], "read") == 0);
    }
    return emit_error(ERR_INVALID_OPERATION);
}
