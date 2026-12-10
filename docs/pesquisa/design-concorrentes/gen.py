import json, html
d=json.load(open('./dados.json'))
e=lambda s: html.escape(str(s))
P={p['route']:p for p in d['proposals']}
SEGN={'foco':'Foco e concentração','tutores-ia':'Tutores e estudo com IA','planejamento':'Planejadores e tela de hoje','engajamento':'Aprendizado com engajamento','brasil':'Estudo no Brasil','anti-ia':'Design autoral (fora do estilo IA)'}
R=[ # route meta for specimens
 dict(k='tatil',name='Bancada',tag='Objeto físico',bg='#E6E8E3',sf='#F4F5F1',ink='#1B201E',mut='#4A524E',acc='#F26A1F',acc_ink='#1B201E',dark='#121615',dark_ink='#E9ECE7',disp="'Big Shoulders Display'",dispw=800,body="'Atkinson Hyperlegible Next'",mono="'Martian Mono'",radius='2px',upper=True,
   lines=[('08:30','Cálculo I · derivadas','45 MIN'),('14:00','Trabalho 2 de BD','30 MIN'),('19:00','Aula de Física I','SALA B204')]),
 dict(k='editorial',name='Edição',tag='Editorial e tipográfica',bg='#F2F3EE',sf='#F2F3EE',ink='#101210',mut='#5B5F57',acc='#FFD400',acc_ink='#101210',dark='#FFD400',dark_ink='#101210',disp="'Archivo'",dispw=800,body="'Literata'",mono="'IBM Plex Mono'",radius='0',upper=True,
   lines=[('08:30','Cálculo I · derivadas','45 MIN'),('14:00','Trabalho 2 de BD','30 MIN'),('19:00','Aula de Física I','B204')]),
 dict(k='mundo',name='Mirante',tag='Mundo vivo',bg='#E4E9E2',sf='#F6F7F1',ink='#17211C',mut='#46534B',acc='#F2B705',acc_ink='#17211C',dark='#1E2D36',dark_ink='#DDE7E0',disp="'Bricolage Grotesque'",dispw=700,body="'Atkinson Hyperlegible Next'",mono="'Martian Mono'",radius='2px',upper=False,
   lines=[('08:30','Cálculo I · derivadas','45 MIN'),('14:00','Trabalho 2 de BD','30 MIN'),('19:00','Aula de Física I','B204')]),
]
def roda(c, fg, acc):
    import math
    ticks=''.join(f'<line x1="{60+44*math.sin(math.radians(a))}" y1="{60-44*math.cos(math.radians(a))}" x2="{60+(38 if a%30==0 else 41)*math.sin(math.radians(a))}" y2="{60-(38 if a%30==0 else 41)*math.cos(math.radians(a))}" stroke="{fg}" stroke-width="{1.6 if a%30==0 else .8}"/>' for a in range(0,360,6))
    return f'<svg viewBox="0 0 120 120" class="roda" aria-hidden="true"><circle cx="60" cy="60" r="50" fill="none" stroke="{fg}" stroke-opacity=".25" stroke-width="6"/><path d="M60 10 A50 50 0 1 1 16.7 85" fill="none" stroke="{acc}" stroke-width="6"/>{ticks}<text x="60" y="68" text-anchor="middle" fill="{fg}" font-size="26" font-weight="800" style="font-family:{c["disp"]},sans-serif">45</text></svg>'
def specimen(c):
    up=(lambda s:s.upper()) if c['upper'] else (lambda s:s)
    rows=''.join(f'<div class="ln" style="border-color:{c["mut"]}55"><span style="font-family:{c["mono"]},monospace;color:{c["mut"]}">{e(t)}</span><b>{e(n)}</b><span style="font-family:{c["mono"]},monospace;color:{c["mut"]}">{e(m)}</span></div>' for t,n,m in c['lines'])
    sky=''
    if c['k']=='mundo':
        sky='<svg class="sky" viewBox="0 0 300 70" preserveAspectRatio="none" aria-hidden="true"><rect width="300" height="70" fill="#CFE0D6"/><rect y="22" width="300" height="48" fill="#EBD7A0"/><circle cx="230" cy="26" r="9" fill="#F2B705"/><path d="M0 52 L40 34 L80 46 L130 28 L180 44 L230 32 L300 46 V70 H0Z" fill="#46586B" opacity=".55"/><path d="M0 60 Q60 46 120 58 T240 56 T300 58 V70 H0Z" fill="#2F5A3F"/></svg>'
    note={'tatil':'Bloco com aba na cor do agente, régua de horas, chanfro de 2 px','editorial':'Edição nº 41 · tabela de horários com filete de 1 px','mundo':'Janela com a paisagem na hora real, placas opacas'}[c['k']]
    btn=f'<span class="go" style="background:{c["acc"]};color:{c["acc_ink"]};border-radius:{c["radius"]};font-family:{c["disp"]},sans-serif">{e(up("Começar foco"))}</span>'
    focus=f'<div class="fz" style="background:{c["dark"]};color:{c["dark_ink"]}">{roda(c,c["dark_ink"],c["acc"] if c["k"]!="editorial" else "#101210")}<span style="font-family:{c["mono"]},monospace">{e(up("Sessão de foco"))}</span></div>'
    return f'''<figure class="spec" style="background:{c["bg"]};color:{c["ink"]};font-family:{c["body"]},sans-serif">
{sky}<div class="sp-in"><div class="sp-top" style="font-family:{c["mono"]},monospace;color:{c["mut"]}">{e(up("qui 10 dez"))}{' · edição nº 41' if c['k']=='editorial' else ''}</div>
<div class="sp-h" style="font-family:{c["disp"]},sans-serif;font-weight:{c["dispw"]};font-stretch:{'62%' if c['k']=='editorial' else '100%'}">{e(up("Hoje") if c['k']!='mundo' else "Boa tarde, Ana")}</div>
<p class="sp-tutor" style="border-color:{c["acc"] if c['k']!='editorial' else c['ink']}">Três blocos até as 19h. Cálculo pesa mais por causa da prova de sábado.</p>
{rows}{btn}</div>{focus}
<figcaption style="font-family:{c["mono"]},monospace;color:{c["mut"]}">{e(note)}</figcaption></figure>'''
def sw(p):
    return ''.join(f'<li><i style="background:{e(c["hex"])}"></i><code>{e(c["hex"])}</code><span>{e(c["role"])}</span></li>' for c in p['palette'])
SCR=[('hoje','Hoje'),('tutor','Tutor'),('menu','Menu'),('equipe','Equipe'),('boas_vindas','Boas-vindas'),('sessao_de_foco_roda','Sessão de foco e Roda'),('quiz_e_fim','Fim da sessão e Quiz')]
def route_sec(c):
    p=P[c['k']]
    scr=''.join(f'<div class="scr"><h4>{n}</h4><p>{e(p["screens"][k])}</p></div>' for k,n in SCR)
    bor=''.join(f'<li>{e(b)}</li>' for b in p['borrowed_from'])
    return f'''<section class="band route" id="rota-{c["k"]}"><div class="wrap">
<h2>{e(c["name"])} <small>{e(c["tag"])}</small></h2>
<div class="two"><div><p class="lead">{e(p["concept"])}</p><h3>Por que não parece app genérico de IA</h3><p>{e(p["why_not_generic_ai"])}</p></div>
<div><h3>Paleta</h3><ul class="sw">{sw(p)}</ul><h3>Tipografia</h3><p>{e(p["typography"])}</p></div></div>
<h3>Como cada tela fica</h3><div class="scrs">{scr}</div>
<div class="two"><div><h3>Imagem</h3><p>{e(p["imagery"])}</p><h3>Movimento</h3><p>{e(p["motion"])}</p><h3>Agentes</h3><p>{e(p["agents_representation"])}</p></div>
<div><h3>Engajamento</h3><p>{e(p["engagement"])}</p><h3>Celular e desktop</h3><p>{e(p["mobile_vs_desktop"])}</p><h3>Riscos</h3><p>{e(p["risks"])}</p><h3>Acessibilidade</h3><p>{e(p["accessibility"])}</p></div></div>
<details><summary>De onde veio cada ideia ({len(p["borrowed_from"])} referências)</summary><ul class="bor">{bor}</ul></details>
</div></section>'''
def seg_sec(s):
    refs=''.join(f'''<tr><td><b>{e(r["product"])}</b>{'' if not r.get('url') else '<br><span class="src">'+e(r['url'])+'</span>'}</td><td>{e(r["distinctive"])}</td><td>{e(r["lesson_for_edumind"])}</td><td>{'conferido' if r['confidence'].startswith('verif') else 'memória'}</td></tr>''' for r in s['references'])
    v=sum(r['confidence'].startswith('verif') for r in s['references'])
    return f'''<div class="seg"><h3>{e(SEGN.get(s["segment"],s["segment"]))} <small>{len(s["references"])} produtos · {v} conferidos na fonte</small></h3><p>{e(s["segment_patterns"])}</p>
<details><summary>Ver os produtos</summary><div class="scroll"><table class="stack"><thead><tr><th>Produto</th><th>O que é próprio dele</th><th>Lição para o EduMind</th><th>Fonte</th></tr></thead><tbody>{refs}</tbody></table></div></details></div>'''
nref=sum(len(s['references']) for s in d['research']); nver=sum(r['confidence'].startswith('verif') for s in d['research'] for r in s['references'])
T=open('./tpl.html').read()
out=(T.replace('%%SPECS%%',''.join(specimen(c) for c in R))
 .replace('%%ROUTES%%',''.join(route_sec(c) for c in R))
 .replace('%%SEGS%%',''.join(seg_sec(s) for s in d['research']))
 .replace('%%NREF%%',str(nref)).replace('%%NVER%%',str(nver)))
open('./index.html','w').write(out)
print(nref,nver,len(out))
