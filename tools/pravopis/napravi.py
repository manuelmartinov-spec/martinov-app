#!/usr/bin/env python3
"""Pravila za proveru pravopisa u aplikaciji (lib/pravopis/sr.txt i en.txt).

Ulaz (preuzeti pre pokretanja, ne čuvaju se u projektu):
  SR_DIC  npm dictionary-sr-latn (Goran Rakić, hunspell-sr; LGPL/MPL/GPL ili CC BY-SA 3.0) – index.dic
  EN_AFF, EN_DIC  npm dictionary-en (SCOWL en_US; MIT/BSD) – index.aff, index.dic
  SR_FREQ, EN_FREQ  hermitdave/FrequencyWords 2018 sr_full.txt / en_full.txt (CC BY-SA 4.0)
Upotreba: python3 -I napravi.py SR_DIC EN_AFF EN_DIC SR_FREQ EN_FREQ IZLAZ_DIR

Izlaz: reči sortirane, „prednji kod“ (prvi znak = koliko slova je isto kao u prethodnoj reči, chr(48+n)),
pa ostatak reči, pa opciono TAB + učestalost (chr(97+round(log2(broj))) ) za reči iz liste učestalosti.
Iz srpskog rečnika se izbacuju „reči bez kvačica“ koje su u stvari greške (npr. covek, mozda, nesto):
ako postoji ista reč sa kvačicama koja je bar 10× češća, a reč nije na spisku PRAVE.
"""
import sys, re, math, collections, os

PRAVE = set("""sto zao vise kuce kuca reci nas vas ista los sef sa se sat sale casa kosa pas sin sam zar
para pare ce kao muza sir sise case kod pod rad rada lak laka laku lake lakom luk luka sto stu sta
dim dima zid zida zidu zidove pile pila pilom sipa vez veza cas cast car cara grad grada kos koza
rak raka sok soka bas mac maca poceti ruza vrata visi visina visine kuci sarma sarmu kaca placa brze teze
cista postu plastom lesa""".split())
# reči iz radionice i sa dokumenata koje rečnik nema (dodaju se srpskom)
RADIONICA = """mdf iverica iverice iverici medijapan medijapana bajc bajca bajcom bajcovanje bajcovano bajcovana bajcovan
bajcovani bajcovane tapaciranje tapacirano tapacirana tapaciran tapacirani tapacirane gazište gazišta gazištu gazišima
kant kanta kantom kantovanje kantovano kantovana hpl lesonit lesonita lesonitom šperploča šperploče šperploču šperpločom
furniranje furnirano furnirana furniran furnirani furnirane furnirom furnirski furnirska furnirsko
fiokom fiokama falc falca falcovanje falcovano uljeno uljena uljen uljeni uljene uljenje voskirano voskirana voskiranje
monocoat rubio osmo hettich blum grass pdv pdv-a pdv-om ral cnc ral-u ugaona ugaoni ugaono masivni masivna masivno
masivnog masivne masivnih lamel lamela lamele lamelirani lamelirana lamelirano tipl tiplovi tiplova tiplom tiplovanje
konfirmat konfirmata konfirmati vijak vijci vijaka šarka šarke šarki šarkama klizač klizači klizača klizačima
tandembox legrabox nogare nogara nogari postolje postolja postoljem podnožje podnožja čelična čelični čelično čeličnih
plastifikacija plastificirano plastificirana plastificiran farbano farbana farban farbani farbane plastificirane
predračun predračuna predračunu predračunom predračuni avansni avansnog avansnom avansna avansno otpremnica otpremnice
otpremnici kom kompleta komplet dostava dostave dostavom montaža montaže montažom montiranje isporuka isporuke isporukom e-mail email
trpezarijski trpezarijska trpezarijsko trpezarijskog klubski klubska klubskih komoda komode komodom plakar plakara
""".split()

def fold(w):
    return w.replace('č','c').replace('ć','c').replace('š','s').replace('ž','z').replace('đ','dj')

def freq(path):
    d={}
    with open(path,encoding='utf-8') as f:
        for l in f:
            a=l.rstrip('\n').split(' ')
            if len(a)==2 and a[1].isdigit(): d[a[0]]=int(a[1])
    return d

def expand_en(aff,dic):
    pf={};sf={}
    cur=None
    for l in open(aff,encoding='utf-8'):
        a=l.split()
        if len(a)>=4 and a[0] in('PFX','SFX') and len(a)==4 and a[2] in('Y','N'):
            cur=(a[0],a[1]);(pf if a[0]=='PFX' else sf)[a[1]]={'cross':a[2]=='Y','r':[]};continue
        if len(a)>=5 and a[0] in('PFX','SFX'):
            strip='' if a[2]=='0' else a[2];add=a[3].split('/')[0];add='' if add=='0' else add;cond=a[4]
            rx=re.compile(('^'+cond) if a[0]=='PFX' else (cond+'$')) if cond!='.' else None
            (pf if a[0]=='PFX' else sf)[a[1]]['r'].append((strip,add,rx))
    out=set()
    lines=open(dic,encoding='utf-8').read().split('\n')[1:]
    for l in lines:
        if not l: continue
        w,_,fl=l.partition('/')
        if any(ch.isdigit() for ch in w): continue
        fl=set(fl)
        forms=[w]
        sfx=[]
        for f in fl:
            if f in sf:
                for strip,add,rx in sf[f]['r']:
                    if rx and not rx.search(w): continue
                    if strip and not w.endswith(strip): continue
                    nw=(w[:-len(strip)] if strip else w)+add
                    forms.append(nw);sfx.append((nw,sf[f]['cross']))
        for f in fl:
            if f in pf:
                for strip,add,rx in pf[f]['r']:
                    for base,cross in [(w,True)]+sfx:
                        if base is not w and not (cross and pf[f]['cross']): continue
                        if rx and not rx.search(base): continue
                        if strip and not base.startswith(strip): continue
                        forms.append(add+(base[len(strip):] if strip else base))
        out.update(forms)
    return out

def bucket(n):
    return chr(97+min(25,max(0,round(math.log2(n))))) if n>0 else ''

def write(path,words,fr):
    prev='';out=[]
    for w in sorted(words):
        i=0;m=min(len(w),len(prev),40)
        while i<m and w[i]==prev[i]: i+=1
        b=bucket(fr.get(w.lower(),0)) if fr else ''
        out.append(chr(48+i)+w[i:]+('\t'+b if b else ''));prev=w
    open(path,'w',encoding='utf-8').write('\n'.join(out)+'\n')
    return len(out)

def main(sr_dic,en_aff,en_dic,sr_fq,en_fq,outdir):
    SR=set(w for w in open(sr_dic,encoding='utf-8').read().split('\n')[1:] if w and not any(c.isdigit() for c in w))
    SR.update(RADIONICA)
    FS=freq(sr_fq)
    groups=collections.defaultdict(list)
    for w in SR:
        f=fold(w.lower())
        if f!=w.lower(): groups[f].append(w)
    drop=[]
    for p in list(SR):
        if p in PRAVE or p!=p.lower(): continue
        if p not in groups: continue
        best=max(groups[p],key=lambda v:FS.get(v.lower(),0))
        fb=FS.get(best.lower(),0);fp=FS.get(p,0)
        if fb>=10*max(fp,1) and fb>=20: drop.append((fb,p,best))
    for _,p,_ in drop: SR.discard(p)
    # reči sa kvačicama koje nikad nisu viđene, a imaju „rođaka“ koji jeste viđen – ne nude se (npr. ćovek pored čovek)
    junk=[]
    for k,vs in groups.items():
        seen=[v for v in vs if FS.get(v.lower(),0)>0]
        if seen:
            for v in vs:
                if FS.get(v.lower(),0)==0 and v in SR and v==v.lower(): junk.append(v)
    for v in junk: SR.discard(v)
    EN=expand_en(en_aff,en_dic)
    FE=freq(en_fq)
    os.makedirs(outdir,exist_ok=True)
    n1=write(os.path.join(outdir,'sr.txt'),SR,FS)
    n2=write(os.path.join(outdir,'en.txt'),EN,FE)
    drop.sort(reverse=True)
    print('sr',n1,'en',n2,'izbačeno bez kvačica',len(drop),'nikad viđene sa kvačicama',len(junk))
    return drop
if __name__=='__main__':
    d=main(*sys.argv[1:7])
    if len(sys.argv)>7:
        open(sys.argv[7],'w',encoding='utf-8').write('\n'.join(f'{p}\t{b}\t{fb}' for fb,p,b in d))
