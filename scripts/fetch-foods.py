import json,sys,subprocess,time,urllib.parse,math
pk=sys.argv[1]; out=sys.argv[2]; cap=int(sys.argv[3]) if len(sys.argv)>3 else 10**9
def curl(url):
    for i in range(6):
        r=subprocess.run(['curl','-sS','-L','-m','180','-A','Mozilla/5.0','-H','X-Requested-With: XMLHttpRequest','-H',f'Referer: https://www.data.go.kr/data/{pk}/standard.do',url],capture_output=True)
        if r.returncode==0 and r.stdout[:1] in (b'[',b'{'): return json.loads(r.stdout)
        time.sleep(8)
    raise SystemExit('failed '+url[:120])
h=curl(f'https://www.data.go.kr/download/columList.json?pk={pk}&ext=JSON')
total=h['totalCount']; cols=h['tableVO']['colNmList']; table=h['tableVO']['svcTableNm']
print(h['fileName'],'total',total,flush=True)
rows=[]
per=10000
for page in range(1,math.ceil(min(total,cap)/per)+1):
    q=[('publicDataPk',pk)]+[('colNmList',c) for c in cols]+[('totalCount',total),('svcTableNm',table),('perPage',per),('page',page)]
    data=curl('https://www.data.go.kr/download/standard.json?'+urllib.parse.urlencode(q))
    rows+=data; print(' page',page,len(data),flush=True); time.sleep(3)
json.dump({'columns':[(c['columNm'],c['columCode']) for c in h['columList']],'rows':rows},open(out,'w'),ensure_ascii=False)
print('saved',len(rows))
