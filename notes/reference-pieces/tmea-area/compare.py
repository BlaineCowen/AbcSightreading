import re,sys,collections as C
from fractions import Fraction as Fr
L="CDEFGAB"; DN=["do","re","mi","fa","so","la","ti"]
def parse(body):
    bars=[]
    for b in body.split("|"):
        ev=[]
        for m in re.finditer(r"(\(tie\))?([zA-Ga-g])([,']*)(\d*)(/?)(\d*)",b):
            tie,l,o,n,sl,d=m.groups()
            dur=Fr(int(n) if n else 1)
            if sl: dur=dur/(int(d) if d else 2)
            p=None if l=="z" else 14+L.index(l.upper())+(7 if l.islower() else 0)+o.count("'")*7-o.count(",")*7
            ev.append([p,dur,bool(tie)])
        if ev: bars.append(ev)
    return bars
def load(f):
    out=[]
    for line in open(f):
        if line.startswith("%") or not line.strip(): continue
        n,k,m,b=line.strip().split("|",3); out.append((n,k,m,parse(b)))
    return out
def metrics(set_):
    A=C.Counter(); deg=C.Counter(); iv=C.Counter(); val=C.Counter(); notes=0; bars=0; per=[]
    for n,k,m,bars_ in set_:
        t=14+L.index(k[0]); beat=Fr(2)
        # merge ties into the previous note for pitch work
        seq=[]
        for bi,b in enumerate(bars_):
            pos=Fr(0)
            for p,d,tie in b:
                if tie and seq: seq[-1][1]+=d; A["tied notes"]+=1
                else: seq.append([p,d,bi,pos])
                pos+=d
        ps=[s for s in seq if s[0] is not None]
        notes+=len(ps); bars+=len(bars_)
        for s in ps: deg[(s[0]-t)%7]+=1; val[s[1]]+=1
        ivs=[abs(b[0]-a[0]) for a,b in zip(ps,ps[1:])]
        for x in ivs: iv[min(x,7)]+=1
        lo=min(s[0]-t for s in ps); hi=max(s[0]-t for s in ps)
        A["span (steps)"]+=hi-lo+1; A["lowest below do"]+=-lo; A["highest above do"]+=hi
        A["rests"]+=sum(1 for s in seq if s[0] is None)
        A["rests inside a bar (not first/last bar)"]+=sum(1 for s in seq if s[0] is None and 0<s[2]<len(bars_)-1)
        A["sixteenths"]+=sum(1 for s in ps if s[1]==Fr(1,2))
        A["dotted eighth + sixteenth"]+=sum(1 for a,b in zip(ps,ps[1:]) if a[1]==Fr(3,2) and b[1]==Fr(1,2))
        A["eighth-quarter-eighth syncopation"]+=sum(1 for a,b,c in zip(ps,ps[1:],ps[2:]) if a[1]==1 and b[1]==2 and c[1]==1 and a[3]%beat==0)
        A["dotted quarter + eighth"]+=sum(1 for a,b in zip(ps,ps[1:]) if a[1]==3 and b[1]==1)
        A["leaps of a 4th+"]+=sum(1 for x in ivs if x>=3)
        A["leaps of a 6th+"]+=sum(1 for x in ivs if x>=5)
        # leap recovery: after a 4th or more, next interval steps the other way
        rec=[(b[0]-a[0], c[0]-b[0]) for a,b,c in zip(ps,ps[1:],ps[2:]) if abs(b[0]-a[0])>=3]
        A["leaps of a 4th+ recovered by step back"]+=sum(1 for x,y in rec if abs(y)==1 and x*y<0)
        A["two leaps in a row (3rd+ each)"]+=sum(1 for a,b in zip(ivs,ivs[1:]) if a>=2 and b>=2)
        # phrase: the half-way bar (4 of 8, 6 of 12) ends on a long note (>= half)
        sung_bars=[bi for bi,b in enumerate(bars_) if any(p is not None for p,_,_ in b)]
        first=sung_bars[0] if all(p is None for p,_,_ in bars_[0]) is False else 1
        half=first+ (len(bars_)-first)//2 -1
        last_in_half=[s for s in ps if s[2]==half]
        if last_in_half: A["half-way bar ends on a note of a half or longer"]+= last_in_half[-1][1]>=4
        if last_in_half: A["half-way bar ends on re/so/ti (half cadence)"]+= (last_in_half[-1][0]-t)%7 in (1,4,6)
        A["bars with a note of a half or longer"]+=sum(1 for b in bars_ if any(p is not None and d>=4 for p,d,_ in b))
        rh=[tuple(d for _,d,_ in b) for b in bars_]
        A["bars whose rhythm repeats an earlier bar"]+=sum(1 for i,r in enumerate(rh) if r in rh[:i])
        A["ends on do by step"]+= (ps[-1][0]-t)%7==0 and abs(ps[-1][0]-ps[-2][0])==1
    k=len(set_)
    return k,notes,bars,A,deg,iv,val
def show(label,f):
    k,notes,bars,A,deg,iv,val=metrics(load(f))
    return label,k,notes,bars,A,deg,iv,val
R=[show("TMEA past",sys.argv[1]),show("ours",sys.argv[2])]
print(f"{'':48}{R[0][0]:>12}{R[1][0]:>12}")
print(f"{'exercises':48}{R[0][1]:>12}{R[1][1]:>12}")
print(f"{'notes per bar':48}{R[0][2]/R[0][3]:>12.2f}{R[1][2]/R[1][3]:>12.2f}")
for key in R[0][4].keys()|R[1][4].keys():
    print(f"{key+' (per exercise)':48}{R[0][4][key]/R[0][1]:>12.2f}{R[1][4][key]/R[1][1]:>12.2f}")
print("\nscale degrees (% of notes)")
for d in range(7): print(f"  {DN[d]:46}{100*R[0][5][d]/R[0][2]:>11.0f}%{100*R[1][5][d]/R[1][2]:>11.0f}%")
print("intervals (% of moves)")
nm=["repeat","step","3rd","4th","5th","6th","7th","octave+"]
for d in range(8): print(f"  {nm[d]:46}{100*R[0][6][d]/sum(R[0][6].values()):>11.0f}%{100*R[1][6][d]/sum(R[1][6].values()):>11.0f}%")
print("note values (% of notes)")
names={Fr(1,2):"sixteenth",Fr(1):"eighth",Fr(3,2):"dotted eighth",Fr(2):"quarter",Fr(3):"dotted quarter",Fr(4):"half",Fr(6):"dotted half",Fr(8):"whole"}
for v in sorted(R[0][7].keys()|R[1][7].keys()):
    print(f"  {names.get(v,str(v)):46}{100*R[0][7][v]/R[0][2]:>11.0f}%{100*R[1][7][v]/R[1][2]:>11.0f}%")
