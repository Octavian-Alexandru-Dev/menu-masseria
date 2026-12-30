# Voce definitiva (docs/tutorial.md), secondo passo: divide la lettura di un video
# nelle battute del copione e le mette nella cache dei video (voce "giusy", velocità 1).
#   python demo/voice/split.py <id> <file audio> [secondi ...]     (<id>:3,4 = solo le scene 3 e 4; till/<id>:3,4 = dal copione della cassa)
# Una battuta che ha già la voce definitiva non si sovrascrive: i video girati seguono la sua durata.
# I secondi, facoltativi, sono pause dove spezzare l'ascolto: servono se il
# riconoscimento salta un paragrafo (somiglianza sotto 1.000). Richiede faster-whisper e numpy.
import json,re,sys,unicodedata,difflib,subprocess,hashlib,os,tempfile
import numpy as np, wave
from faster_whisper import WhisperModel
class sf:
    @staticmethod
    def read(f):
        w=wave.open(f); return np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(np.float64)/32768, w.getframerate()
    @staticmethod
    def write(f,x,r):
        w=wave.open(f,"w"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(r); w.writeframes((np.clip(x,-1,1)*32767).astype(np.int16).tobytes()); w.close()
ROOT=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); CACHE=subprocess.run(["node","--input-type=module","-e","import{VOICES}from'./demo/tutorials/archive.js';console.log(VOICES)"],cwd=ROOT,capture_output=True,text=True,check=True).stdout.strip()+"/"; os.makedirs(CACHE,exist_ok=True)
pick,src=sys.argv[1:3]; vid=pick.split(":")[0].split("/")[-1]; steps=[{"say":x} for x in json.loads(subprocess.run(["node",ROOT+"/demo/voice/prompts.js","--json",pick],capture_output=True,check=True).stdout)[vid]]
full=f"{tempfile.mkdtemp()}/{vid}.wav"; subprocess.run(["ffmpeg","-y","-loglevel","error","-i",src,"-af","atempo=0.94","-ac","1","-ar","44100",full],check=True)
A,R=sf.read(full); a16=subprocess.run(["ffmpeg","-loglevel","error","-i",full,"-ac","1","-ar","16000","-f","f32le","-"],capture_output=True,check=True).stdout
m=WhisperModel("large-v3-turbo",device="cpu",compute_type="int8",cpu_threads=6)
class Wd:
    def __init__(s,w,o): s.word,s.start,s.end=w.word,w.start+o,w.end+o
X=np.frombuffer(a16,np.float32); cuts=[0]+[float(t) for t in sys.argv[3:]]+[len(X)/16000]; W=[]
for t0,t1 in zip(cuts,cuts[1:]):  # ascolto a pezzi: su un file lungo il riconoscimento può saltare un paragrafo
    segs,_=m.transcribe(X[int(t0*16000):int(t1*16000)],language="it",word_timestamps=True,beam_size=5,condition_on_previous_text=False)
    W+=[Wd(w,t0) for s in segs for w in s.words]
NUM={"1":"uno","2":"due","3":"tre","5":"cinque","8":"otto","20":"venti","30":"trenta"}
def norm(t):
    t=unicodedata.normalize("NFD",t.lower()); t="".join(c for c in t if not unicodedata.combining(c)); t=re.sub(r"[^a-z0-9]","",t); return NUM.get(t,t)
T=[norm(w.word) for w in W]
# allineamento globale sui caratteri: ogni confine tra battute cade in un punto preciso del parlato
ref="".join(norm(x) for s in steps for x in re.split(r"[\s']+",s["say"])); hyp="".join(T); own=[i for i,t in enumerate(T) for _ in t]
sm=difflib.SequenceMatcher(None,ref,hyp,autojunk=False); pos={}
for b in sm.get_matching_blocks():
    for k in range(b.size): pos[b.a+k]=b.b+k
H=R//200; env=np.array([np.sqrt(np.mean(A[i:i+H]**2)) for i in range(0,len(A)-H,H)]); quiet=env<max(0.004,np.percentile(env,95)*0.03)
def gap(t0,t1):
    a,b=max(0,int(t0*200)),min(len(env),int(t1*200)); best=(0,None); i=a
    while i<b:
        if quiet[i]:
            j=i
            while j<b and quiet[j]: j+=1
            if j-i>best[0]: best=(j-i,(i/200,j/200))
            i=j
        else: i+=1
    return best
bounds=[]; c=0
for s in steps[:-1]:
    c+=len("".join(norm(x) for x in re.split(r"[\s']+",s["say"])))
    l=next(pos[k] for k in range(c-1,-1,-1) if k in pos); r=next(pos[k] for k in range(c,len(ref)) if k in pos)
    n,g=gap(W[own[l]].end-0.3,W[own[r]].start+0.35)
    bounds.append(g or (W[own[l]].end,)*2); 
    if n*5<100: print(f"  << pausa corta ({n*5} ms) dopo: {s['say'][-50:]}")
loud=np.flatnonzero(~quiet); first,last=loud[0]/200,(loud[-1]+1)/200
print(f"{vid}: {len(A)/R:.1f} s, somiglianza testo {sm.ratio():.3f}")
for op,i1,i2,j1,j2 in sm.get_opcodes():
    if op!="equal": print(f"   diverso: scritto «{ref[max(0,i1-8):i2+8]}» sentito «{hyp[max(0,j1-8):j2+8]}»")
starts=[first]+[b[1] for b in bounds]; ends=[b[0] for b in bounds]+[last]
for s,t0,t1 in zip(steps,starts,ends):
    a,b=max(0,int((t0-.04)*R)),min(len(A),int((t1+.10)*R)); clip=A[a:b].copy(); f=int(.01*R); clip[:f]*=np.linspace(0,1,f); clip[-f:]*=np.linspace(1,0,f)
    name=hashlib.sha256(f"giusy 1\n{s['say']}".encode()).hexdigest()[:20]; old=os.path.exists(f"{CACHE}{name}.wav")
    if not old: sf.write(f"{CACHE}{name}.wav",clip,R)
    print(f"   {t0:6.2f}-{t1:6.2f} {len(s['say'])/(t1-t0):4.1f} car/s  {s['say'][:70]}{'  (c\'era già)' if old else ''}")
