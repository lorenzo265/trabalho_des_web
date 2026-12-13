import json,sys
# partir do canvas.json lido do artefato (versão atual), preservando tudo que não muda
base = json.load(open('/home/claude/moodboard/gen/canvas_base.json'))
done = sys.argv[1].split(',') if len(sys.argv)>1 else []
H = json.load(open('/home/claude/moodboard/gen/heights.json'))

NEW = {  # arquivo: (x, y, título)
 'Impressionismo.dc.html': (0,    2000, 'Moodboard: Impressionismo'),
 'Serie.dc.html':          (1440, 2000, 'Moodboard: Hoje em quatro luzes'),
 'Referencias.dc.html':    (3312, 2000, 'Moodboard: Referências'),
 'Cores.dc.html':          (0,    4700, 'Moodboard: Cores'),
 'Fontes.dc.html':         (1440, 4700, 'Moodboard: Fontes'),
 'Movimento.dc.html':      (2880, 4700, 'Moodboard: Movimento'),
}
WID = {'Impressionismo.dc.html':1360,'Serie.dc.html':1792,'Referencias.dc.html':1280,'Cores.dc.html':1360,'Fontes.dc.html':1360,'Movimento.dc.html':1360}

# reposicionar direções e ideias abaixo do moodboard
DIR_Y = 8060
for k in ['Caderno.dc.html','Companheiro.dc.html','Painel.dc.html','Campus.dc.html']:
    base['boards'][k]['y']=DIR_Y
base['boards']["Ideas.dc.html"]["y"]=9460
base['notes']['t2']['y']=DIR_Y-300
base['notes']['t3']['y']=9460-300

for f in done:
    x,y,t = NEW[f]
    base['boards'][f]={'x':x,'y':y,'w':WID[f],'h':H[f],'title':t}
    if f=='Movimento.dc.html': base['boards'][f]['is_interactive']=True
    if f not in base['order']:
        # logo depois de Research, na ordem de criação
        idx = base['order'].index('Research.dc.html')+1
        extra=[o for o in base['order'] if o in NEW]
        base['order'].insert(idx+len(extra), f)
if done:
    base['notes']['t4']={'x':0,'y':1700,'text':'Moodboard: luz e estilo','kind':'title1','maxW':4592}
    base['notes']['t5']={'x':0,'y':4400,'text':'Moodboard: cor, fonte e movimento','kind':'title1','maxW':4240}
json.dump(base,open('/home/claude/moodboard/project/canvas.json','w'),ensure_ascii=False,indent=2)
print(json.dumps(base['order']))
