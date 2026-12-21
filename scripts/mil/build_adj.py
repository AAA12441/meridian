#!/usr/bin/env python3
"""世界地図の国の形（src/engine/wx/world/geo.ts）から陸上で国境を接する国の組を作る（v42）。

使い方: python3 -I scripts/mil/build_adj.py src/engine/wx/world/geo.ts > /tmp/adj.txt
・TopoJSON の共有された境界線は簡略化後も同じ座標を通るので、2点以上を共有する国を「陸上で隣接」とする
・出力は「ISOISO|ISOISO|…」（ISO の順に並べた組）。src/engine/wx/geopolitics/war/adj.ts の LAND_ADJ に貼る
・Natural Earth（パブリックドメイン）由来の表示用の目安で、国境・領土に関する立場を示すものではない
"""
import re,sys,json,math
src=open(sys.argv[1],encoding='utf-8').read()
m=re.search(r'export const GEO: Record<string, string> = (\{.*?\});',src,re.S)
geo=json.loads(m.group(1))
pts={}
for iso,d in geo.items():
    s=set(); x=y=0; sx=sy=0
    for cmd,args in re.findall(r'([MLlmzZ])([^MLlmzZ]*)',d):
        nums=[float(v) for v in re.findall(r'-?\d+(?:\.\d+)?',args)]
        if cmd in 'zZ': x,y=sx,sy; continue
        prs=list(zip(nums[0::2],nums[1::2]))
        for i,(a,b) in enumerate(prs):
            if cmd=='M' or (cmd=='m' and i==0 and False): x,y=a,b; sx,sy=x,y
            elif cmd=='m': x,y=x+a,y+b; sx,sy=x,y
            elif cmd=='L': x,y=a,b
            else: x,y=x+a,y+b
            s.add((round(x,1),round(y,1)))
    pts[iso]=s
from collections import defaultdict
own=defaultdict(set)
for iso,s in pts.items():
    for p in s: own[p].add(iso)
cnt=defaultdict(int)
for p,isos in own.items():
    if len(isos)>1:
        l=sorted(isos)
        for i in range(len(l)):
            for j in range(i+1,len(l)): cnt[(l[i],l[j])]+=1
pairs=sorted(k for k,v in cnt.items() if v>=2)
print(len(pairs), file=sys.stderr)
print('|'.join(a+b for a,b in pairs))
