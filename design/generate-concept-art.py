"""Render original CANOPY UI concept plates as editable SVG and PNG.

Requires Pillow. These are designed reference plates, not browser screenshots.
All displayed project observations are illustrative. No network or source scan.
"""
from pathlib import Path
import html
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent
W, H = 1440, 960
COL = dict(bg='#F4F6F4', panel='#FFFFFF', text='#1D2D23', muted='#5D6D63', border='#DCE4DE', soft='#EDF2EE', green='#286442', greenbg='#E5EFE8', blue='#2B5B79', bluebg='#E9F2F8', amber='#785419', amberbg='#FAF0D9', red='#8C4240', redbg='#F8ECEB')
FONTS = Path('/usr/share/fonts/truetype/dejavu')

class Plate:
    def __init__(self, title):
        self.im = Image.new('RGB', (W,H), COL['bg'])
        self.d = ImageDraw.Draw(self.im)
        self.svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img"><title>{html.escape(title)}</title><desc>Original interface concept. Illustrative data, not a product screenshot.</desc>']
        self.rect(0,0,W,H,COL['bg'],0)
    def font(self, size, bold=False, mono=False):
        name = 'DejaVuSansMono' if mono else 'DejaVuSans'
        if bold: name += '-Bold'
        path = FONTS / (name+'.ttf')
        return ImageFont.truetype(str(path), size)
    def rect(self,x,y,w,h,fill=None,r=12,stroke=None):
        fill = fill or COL['panel']
        self.d.rounded_rectangle((x,y,x+w,y+h),radius=r,fill=fill,outline=stroke,width=1)
        self.svg.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}"'+(f' stroke="{stroke}"' if stroke else '')+'/>')
    def line(self,x,y,x2,y2,color=None):
        color=color or COL['border']
        self.d.line((x,y,x2,y2),fill=color,width=1)
        self.svg.append(f'<line x1="{x}" y1="{y}" x2="{x2}" y2="{y2}" stroke="{color}"/>')
    def text(self,x,y,text,size=17,color=None,bold=False,mono=False):
        color=color or COL['text']; font=self.font(size,bold,mono)
        self.d.text((x,y),text,font=font,fill=color,anchor='lt')
        family='DejaVu Sans Mono' if mono else 'DejaVu Sans, sans-serif'
        self.svg.append(f'<text x="{x}" y="{y+size*.82}" fill="{color}" font-family="{family}" font-size="{size}" font-weight="{600 if bold else 400}">{html.escape(text)}</text>')
    def wrap(self,x,y,text,maxwidth,size=17,color=None,lineheight=None,bold=False):
        font=self.font(size,bold); lines=[]; line=''
        for word in text.split():
            nxt=(line+' '+word).strip()
            if self.d.textlength(nxt,font=font)>maxwidth and line:
                lines.append(line);line=word
            else:line=nxt
        if line:lines.append(line)
        for i,line in enumerate(lines):self.text(x,y+i*(lineheight or size+8),line,size,color,bold)
        return len(lines)*(lineheight or size+8)
    def pill(self,x,y,text,state='green',width=None):
        width=width or int(self.d.textlength(text,font=self.font(14)))+24
        self.rect(x,y,width,29,COL[state+'bg'],7)
        self.text(x+12,y+7,text,14,COL[state])
        return width
    def button(self,x,y,text,primary=False,width=None):
        width=width or int(self.d.textlength(text,font=self.font(16)))+30
        self.rect(x,y,width,39,COL['green'] if primary else COL['panel'],8,None if primary else COL['border'])
        self.text(x+15,y+11,text,16,'#FFFFFF' if primary else COL['text'])
        return width
    def field(self,x,y,label,value,w=550,source=None):
        self.text(x,y,label,17,bold=True)
        if source:self.text(x+w-190,y+2,source,13,COL['muted'])
        self.rect(x,y+30,w,43,COL['panel'],8,COL['border'])
        self.text(x+13,y+44,value,16)
    def shell(self,active='All projects',project=None):
        self.rect(0,0,W,88,COL['panel'],0)
        self.line(0,88,W,88)
        self.rect(32,24,39,39,COL['green'],10);self.text(44,33,'C',24,'#FFFFFF',True)
        self.text(86,25,'CANOPY',22,bold=True)
        self.text(86,53,'Oh My Pi · one global installation',12,COL['muted'])
        for x,label in [(460,'All projects'),(595,'Settings'),(706,'Administration')]:
            if label==active:self.rect(x-12,24,135 if label=='Administration' else 113,40,COL['greenbg'],8)
            self.text(x,37,label,15,COL['green'] if label==active else COL['muted'])
        self.pill(1000,30,'Update available','amber',155)
        self.button(1180,24,'Commands',width=142)
        self.text(32,920,'ILLUSTRATIVE DATA · ORIGINAL CONCEPT PLATE · NO OMP CONNECTION',12,COL['muted'])
        self.text(1180,920,'CANOPY / 2026',12,COL['muted'])
        if project:self.text(32,108,'All projects  /  '+project,15,COL['muted'])
    def save(self,name):
        self.svg.append('</svg>')
        (OUT/(name+'.svg')).write_text('\n'.join(self.svg),encoding='utf-8')
        self.im.save(OUT/(name+'.png'),optimize=True)
        return self.im

def portfolio():
    p=Plate('CANOPY portfolio dashboard');p.shell()
    p.text(32,121,'All projects',33,bold=True)
    p.text(33,169,'Work, ownership and source observations across your tracked projects.',17,COL['muted'])
    p.button(1200,119,'Import project',True,207)
    stats=[('4','tracked projects'),('3 / 4','task sources observed'),('4','workers running'),('2','blocked items')]
    for x,(value,label) in zip([33,330,700,1060],stats):
        p.text(x,222,value,30,bold=True);p.text(x+105,233,label,15,COL['muted'])
    data=[('TADA','Example platform team','Active','main','3 / 8',.375,'1 needs breakdown','2 running','640 files · 18.4 MB','+1.2 MB since baseline','Current focus: Define the acceptance contract','Observed just now'),('Documenter','Example tools team','Active','docs/refresh','6 / 9',.667,'1 blocked','1 running','318 files · 8.2 MB','−0.6 MB since baseline','Current focus: Verify documentation coverage','Observed 2 min ago'),('NOESIS','Unassigned','Paused','main','2 / 5',.4,'1 needs breakdown','1 running','411 files · 12.6 MB','Baseline pending','Current focus: Resolve dependency evidence','Last known · 24 min ago'),('UI Design Studio','Example design team','Active','main','Not yet observed',0,'Unknown work data','Workers unknown','File measurements unknown','Baseline pending','Registered and waiting for a task source','No task observation')]
    for i,d in enumerate(data):
        x=32+(i%2)*704;y=293+(i//2)*297
        name,owner,state,branch,count,ratio,gap,workers,files,delta,focus,fresh=d
        p.rect(x,y,672,274,COL['panel'],13,COL['border'])
        p.text(x+22,y+20,name,24,bold=True);p.pill(x+540,y+20,state,'amber' if state=='Paused' else 'green',110)
        p.text(x+22,y+57,owner+'  ·  '+branch,14,COL['muted'])
        p.text(x+22,y+92,count,25,bold=True)
        if ratio:p.text(x+155,y+101,'defined leaves verified',14,COL['muted'])
        p.rect(x+22,y+129,628,6,COL['soft'],3)
        if ratio:p.rect(x+22,y+129,int(628*ratio),6,COL['green'],3)
        p.text(x+22,y+148,gap+'   ·   '+workers,14,COL['muted'])
        p.text(x+22,y+175,files+'   /   '+delta,13,COL['muted'])
        p.line(x+22,y+205,x+650,y+205)
        p.text(x+22,y+221,fresh,13,COL['muted'])
        p.button(x+478,y+217,'Open dashboard',width=173)
    return p.save('01-portfolio')

def project():
    p=Plate('CANOPY project WBS and evidence inspector');p.shell(project='TADA')
    p.text(32,147,'TADA',34,bold=True);p.pill(152,153,'Active','green')
    p.text(32,195,'Example platform team · omp-host /code/TADA · main',16,COL['muted'])
    p.button(1190,147,'Next work',True,217)
    p.text(32,238,'3 / 8 defined leaves verified',19,bold=True)
    p.text(375,241,'1 scope gap    1 blocked    2 running    Current observation',15,COL['muted'])
    tabs=['Overview','WBS','Work map','Readiness','Workers','Usage','History','Settings','Administration']
    x=32
    for label in tabs:
        width=int(p.d.textlength(label,font=p.font(15)))+32
        p.text(x+12,286,label,15,COL['green'] if label=='WBS' else COL['muted'],label=='WBS')
        if label=='WBS':p.rect(x,314,width,3,COL['green'],0)
        x+=width
    p.line(32,318,1407,318)
    p.rect(32,339,855,543,COL['panel'],12,COL['border']);p.rect(909,339,498,543,COL['panel'],12,COL['border'])
    p.text(53,359,'Work breakdown',22,bold=True);p.button(491,354,'Expand all');p.button(628,354,'Collapse all')
    p.text(53,405,'Completed work remains inspectable',14,COL['muted'])
    rows=[(0,'▾  T3','Deliver the project workspace','Needs breakdown','amber'),(1,'▾  E1','Portfolio foundation','Verified','green'),(2,'S1','Project registry','Verified','green'),(2,'S2','Shared read model','Verified','green'),(1,'▾  E2','Project interaction','Active','blue'),(2,'S4','WBS and evidence inspector','Active','blue'),(2,'S5','Acceptance matrix','Blocked','red'),(1,'S3','Define remaining scope','Needs breakdown','amber')]
    for i,(depth,ident,title,status,state) in enumerate(rows):
        y=444+i*51
        if i==0:p.rect(33,y-6,853,50,COL['greenbg'],0)
        p.line(33,y-8,886,y-8)
        p.text(54+depth*23,y+6,ident,15,bold=True)
        p.text(144+depth*21,y+6,title,15)
        p.pill(696,y,status,state,166)
    p.text(931,361,'T3 · Deliver the project workspace',20,bold=True)
    p.pill(931,397,'Incomplete: scope remains undefined','amber',380)
    p.text(931,451,'WHY THIS IS NOT COMPLETE',13,COL['muted'],True)
    p.wrap(931,480,'Defined children are only part of the contract. S3 still needs a breakdown and acceptance criteria.',451,18)
    p.line(931,570,1384,570)
    p.text(931,590,'Required evidence',17,bold=True)
    p.wrap(931,621,'Registry behavior verified. Workspace acceptance is still awaiting evidence.',445,16,COL['muted'])
    p.line(931,691,1384,691)
    p.text(931,711,'Related runtime',17,bold=True)
    p.text(931,744,'Worker w-02 · active attempt on S4',15,COL['muted'])
    p.button(931,797,'Explain incomplete',True,210);p.button(1156,797,'Show subtree',width=229)
    return p.save('02-project-workspace')

def settings():
    p=Plate('CANOPY inheritance and administration');p.shell('Settings',project='TADA / Settings')
    p.text(32,145,'Settings that stay connected',32,bold=True)
    p.text(32,190,'Project overrides inherit from your current global defaults when restored.',17,COL['muted'])
    p.rect(32,242,672,637,COL['panel'],12,COL['border']);p.rect(726,242,681,637,COL['panel'],12,COL['border'])
    p.text(54,265,'TADA · Project settings',23,bold=True);p.pill(480,264,'2 overrides','amber',199)
    p.text(54,314,'DISPLAY',13,COL['muted'],True)
    p.field(54,345,'Density','Compact',627,'Project override')
    p.text(54,430,'☑  Override global default',16)
    p.button(427,418,'Restore inheritance',width=254)
    p.line(54,479,681,479)
    p.field(54,502,'Show completed work','Enabled',627,'Inherited from global')
    p.text(54,589,'☐  Override global default',16,COL['muted'])
    p.line(54,635,681,635)
    p.button(54,655,'Restore section inheritance',width=324)
    p.button(54,716,'Restore all project inheritance',width=371)
    p.text(54,773,'Restoring removes overrides; later global changes follow.',14,COL['muted'])
    p.button(54,813,'Save changes',True,177);p.button(244,813,'Discard',width=114)
    p.text(748,265,'Administration',23,bold=True)
    p.text(748,306,'Global installation · every project shares this version',14,COL['muted'])
    p.rect(748,350,637,177,COL['soft'],9)
    p.text(769,369,'Update available',22,bold=True);p.pill(1187,367,'Demo only','amber',174)
    p.text(769,414,'Example v0.8 → v0.9',19)
    p.text(769,449,'Check compatibility, backup, restart impact and recovery.',14,COL['muted'])
    p.button(769,477,'Review update',True,202)
    p.text(748,556,'Diagnostics and repair',20,bold=True)
    p.text(748,589,'Read findings, then preview supported repair actions.',15,COL['muted'])
    p.button(748,622,'Run doctor',width=169);p.button(930,622,'Preview repairs',width=200)
    p.line(748,690,1384,690)
    p.text(748,711,'Reset project settings to global defaults',20,bold=True)
    p.text(748,750,'Scope: selected projects / all tracked projects',15,COL['muted'])
    p.text(748,778,'Preserve tasks, history, source bindings and global setup.',14,COL['muted'])
    p.button(748,813,'Preview settings reset',width=283)
    return p.save('03-settings-administration')

def onboarding():
    p=Plate('CANOPY initial onboarding and remote project import');p.shell()
    p.text(32,122,'One install. All your projects.',33,bold=True)
    p.text(32,170,'Complete setup from the dashboard. You are browsing the OMP host.',17,COL['muted'])
    steps=[('1','Connection'),('2','Project locations'),('3','Import projects'),('4','Ready')]
    for i,(n,label) in enumerate(steps):
        x=32+i*350
        p.rect(x,218,325,54,COL['greenbg'] if i==2 else COL['panel'],9,COL['border'])
        p.text(x+17,235,n+'  '+label,18,COL['green'] if i==2 else COL['muted'],i==2)
    p.rect(32,305,848,573,COL['panel'],12,COL['border']);p.rect(902,305,505,573,COL['panel'],12,COL['border'])
    p.text(54,329,'Locate a project',23,bold=True)
    p.text(54,369,'Host: omp-host · approved base folders only',15,COL['muted'])
    p.field(54,413,'Base folder','Code projects  /code',803)
    p.text(54,513,'/code  /  helpers',17,bold=True)
    p.button(718,498,'Parent',width=139)
    p.line(54,555,857,555)
    for y,name,desc,chosen in [(581,'FAR','Project directory',True),(655,'shared-tools','Directory',False),(729,'examples','Directory',False)]:
        if chosen:p.rect(54,y-7,803,59,COL['greenbg'],8)
        p.text(74,y+7,name,19,bold=True);p.text(411,y+10,desc,15,COL['muted'])
        p.button(720,y+1,'Open',width=116)
    p.text(54,830,'The server rechecks the saved root at import.',14,COL['muted'])
    p.text(925,329,'Import preview',23,bold=True)
    for y,label,value in [(386,'PROJECT NAME','FAR'),(463,'DIRECTORY','/code/helpers/FAR'),(540,'OWNER','Unassigned'),(617,'SOURCE STATE','Not yet observed')]:
        p.text(925,y,label,12,COL['muted'],True);p.text(925,y+27,value,19)
    p.wrap(925,700,'Git, file metrics and work progress appear when their sources are observed.',453,16,COL['muted'])
    p.button(925,800,'Import project',True,225)
    p.button(1162,800,'Do this later',width=223)
    return p.save('04-onboarding-import')

def overview():
    p=Plate('CANOPY project Overview: Git and repository footprint');p.shell(project='TADA / Overview')
    p.text(32,147,'TADA',34,bold=True);p.pill(152,154,'Active','green')
    p.text(32,196,'Example platform team · omp-host /code/TADA',16,COL['muted'])
    p.button(1190,147,'Edit details',width=217)
    p.text(32,249,'Overview',17,COL['green'],True);p.text(170,249,'WBS',17,COL['muted']);p.text(254,249,'Work map',17,COL['muted']);p.text(400,249,'Workers',17,COL['muted']);p.text(530,249,'History',17,COL['muted'])
    p.line(32,285,1407,285)
    p.rect(32,310,672,267,COL['panel'],12,COL['border']);p.rect(726,310,681,267,COL['panel'],12,COL['border'])
    p.text(54,331,'Project identity',23,bold=True)
    for y,label,value in [(380,'OWNER','Example platform team'),(439,'LIFECYCLE','Active'),(498,'OBSERVATION','Task source current · observed just now')]:
        p.text(54,y,label,12,COL['muted'],True);p.text(54,y+23,value,17)
    p.text(748,331,'Git',23,bold=True);p.pill(1269,329,'Example','blue',114)
    for y,label,value in [(380,'BRANCH / HEAD','main · a1b2c3d'),(439,'LAST LOCAL COMMIT','Project registry projection · 2 hours ago'),(498,'LAST RECORDED PUSH','Unknown · no push event source')]:
        p.text(748,y,label,12,COL['muted'],True);p.text(748,y+23,value,17)
    p.rect(32,600,1375,278,COL['panel'],12,COL['border'])
    p.text(54,622,'Repository footprint',23,bold=True)
    p.text(54,664,'Included regular files · logical size · excludes .git, dependencies and build output',15,COL['muted'])
    for x,value,label in [(54,'640','included files'),(375,'18.4 MB','logical bytes'),(754,'+32 files','since baseline'),(1087,'+1.2 MB','since baseline')]:
        p.text(x,711,value,29,bold=True);p.text(x,752,label,15,COL['muted'])
    p.line(54,798,1384,798)
    p.text(54,820,'Comparable baseline: 7 days earlier · scan policy project-files-v1 · complete sample scan',15,COL['muted'])
    p.text(54,848,'Size change is context; acceptance remains in the WBS and evidence views.',13,COL['muted'])
    return p.save('05-project-overview')

if __name__=='__main__':
    images=[portfolio(),project(),settings(),onboarding()]
    overview()
    sheet=Image.new('RGB',(1480,1120),COL['bg']);d=ImageDraw.Draw(sheet)
    font=ImageFont.truetype(str(FONTS/'DejaVuSans-Bold.ttf'),29)
    small=ImageFont.truetype(str(FONTS/'DejaVuSans.ttf'),16)
    d.text((28,25),'CANOPY / dashboard concept',font=font,fill=COL['text'])
    d.text((28,67),'Original UI design plates · illustrative data · see individual SVG/PNG files for full detail',font=small,fill=COL['muted'])
    labels=['Portfolio · every tracked project','Project workspace · work and evidence','Settings · inheritance and recovery','Onboarding · approved folders and import']
    for i,im in enumerate(images):
        x=20+(i%2)*740;y=119+(i//2)*500
        sheet.paste(im.resize((720,480),Image.Resampling.LANCZOS),(x,y))
        d.text((x+8,y-23),labels[i],font=small,fill=COL['muted'])
    sheet.save(OUT/'concept-screens.png',optimize=True)
    print('Created 5 SVG plates, 5 PNG plates and concept-screens.png')
