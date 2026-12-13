from lib import *
P=PAL
HF="font-family:Fraunces,Georgia,serif"
BF="font-family:'Hanken Grotesk',system-ui,sans-serif"

ICONS = {
 'hoje':'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
 'disc':'<path d="M5 4h10a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h10"/>',
 'plano':'<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
 'tutor':'<path d="M4 6a2 2 0 012-2h12a2 2 0 012 2v9a2 2 0 01-2 2H10l-4 3v-3H6a2 2 0 01-2-2z"/>',
}
def icon(k,color):
    return f'<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{ICONS[k]}</svg>'

def shape(kind,c):
    if kind=='todo': return f'<svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10"><circle cx="5" cy="5" r="3.6" fill="none" stroke="{c}" stroke-width="1.8"/></svg>'
    if kind=='wait': return f'<svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10"><path d="M5 .8L9.2 5 5 9.2.8 5z" fill="{c}"/></svg>'
    return f'<svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10"><path d="M1.6 5.2l2.4 2.4 4.4-4.8" fill="none" stroke="{c}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>'

def phone(key, uid, saud, seed):
    p=P[key]; chip=mix(p['papel'],p['p1'],.22); hair=mix(p['papel'],p['tinta'],.14)
    track=mix(p['papel'],p['tinta'],.1)
    def row(t,s,st,kind,first=False):
        bt='' if first else f'border-top:1px solid {hair};'
        return (f'<a href="#" style="display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:60px;box-sizing:border-box;padding:8px 16px;text-decoration:none;color:{p["tinta"]};{bt}">'
          f'<span style="display:flex;flex-direction:column"><span style="font-size:15px;line-height:20px;font-weight:600">{t}</span><span style="font-size:13px;line-height:18px;color:{p["tinta2"]}">{s}</span></span>'
          f'<span style="display:inline-flex;align-items:center;gap:6px;background:{chip};color:{p["tinta"]};font-size:12px;line-height:16px;font-weight:600;padding:4px 10px;border-radius:999px;white-space:nowrap">{shape(kind,p["tinta"])}{st}</span></a>')
    nav=''
    for k,l,act in [('hoje','Hoje',True),('disc','Disciplinas',False),('plano','Plano',False),('tutor','Tutor',False)]:
        col=p['tinta'] if act else p['tinta2']
        bar=f'<span style="position:absolute;top:0;left:50%;margin-left:-14px;width:28px;height:3px;border-radius:2px;background:{p["p1"]}"></span>' if act else ''
        cur=' aria-current="page"' if act else ''
        nav+=(f'<a href="#"{cur} style="position:relative;flex:1;min-height:44px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;text-decoration:none;color:{col};font-size:12px;line-height:16px;font-weight:{700 if act else 500}">{bar}{icon(k,col)}{l}</a>')
    return (
     f'<div style="position:relative;width:390px;height:844px;border-radius:28px;overflow:hidden;background:{p["fundo"]};color:{p["tinta"]};{BF};box-shadow:0 22px 40px -22px rgba(30,30,50,.5)">'
     f'<div style="position:absolute;left:0;top:0;line-height:0">{scene(390,210,key,uid,seed=seed,horizon=.6,n=420,sunx=.74)}</div>'
     f'<div style="position:absolute;left:16px;right:16px;top:112px;display:flex;flex-direction:column;gap:18px">'
       f'<div style="background:{p["papel"]};border-radius:16px;padding:16px;box-shadow:0 14px 22px -12px {mix(p["tinta"],p["p1"],.4)}">'
         f'<div style="{HF};font-weight:600;font-size:30px;line-height:34px">{saud}</div>'
         f'<div style="font-size:14px;line-height:20px;color:{p["tinta2"]};margin-top:4px">3 prazos esta semana. 2 de 4 tarefas hoje.</div></div>'
       f'<div style="display:flex;flex-direction:column;gap:8px"><div style="font-size:13px;line-height:18px;font-weight:600;color:{p["tinta2"]}">Prazos desta semana</div>'
         f'<div style="background:{p["papel"]};border-radius:14px;overflow:hidden">'
           + row('Trabalho 2 · Redes','amanhã','A fazer','todo',True)
           + row('Lista 4 · Cálculo','em 3 dias','A fazer','todo')
           + row('Prova 1 · Dados','nota em 2 dias','Aguardando nota','wait')
         + '</div></div>'
       f'<div style="background:{p["papel"]};border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:10px">'
         f'<div style="display:flex;justify-content:space-between;align-items:baseline"><span style="font-size:15px;line-height:20px;font-weight:600">Plano de hoje</span><span style="font-size:14px;line-height:20px;color:{p["tinta2"]}">2 de 4</span></div>'
         f'<div style="position:relative;height:14px;border-radius:7px;background:{track};overflow:hidden"><div style="position:absolute;left:0;top:0;bottom:0;width:172px;line-height:0;-webkit-mask-image:linear-gradient(90deg,#000 80%,transparent);mask-image:linear-gradient(90deg,#000 80%,transparent)">{field(172,14,[p["p1"],p["p2"],p["p1"]],26,uid+"pw",seed=seed+5,lmin=8,lmax=22,wmin=4,wmax=8)}</div></div>'
         f'<div style="font-size:13px;line-height:18px;color:{p["tinta2"]}">Faltam Normalização e Revisão de Redes.</div></div>'
       f'<div style="background:{p["papel"]};border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:6px">'
         f'<div style="font-size:12px;line-height:16px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:{p["tinta2"]}">Tutor</div>'
         f'<div style="font-size:14px;line-height:20px">Quer mover “Normalização” para amanhã? Hoje você já fez duas tarefas.</div>'
         f'<div style="display:flex;gap:10px;margin-top:6px"><button style="min-height:44px;padding:0 18px;border:0;border-radius:12px;background:{p["acao"]};color:{p["acaoTxt"]};font-size:14px;font-weight:600">Confirmar</button>'
         f'<button style="min-height:44px;padding:0 18px;border:1.5px solid {p["tinta2"]};border-radius:12px;background:transparent;color:{p["tinta"]};font-size:14px;font-weight:600">Agora não</button></div></div>'
     f'</div>'
     f'<nav aria-label="Navegação principal" style="position:absolute;left:0;right:0;bottom:0;height:64px;background:{p["papel"]};border-top:1px solid {hair};display:flex;align-items:center">{nav}</nav>'
     f'</div>')

COLS=[('nevoa','Manhã · 07h','Bom dia.','Luz fria e pálida, ouro baixo no horizonte. Calma para começar o dia.',3),
      ('jardim','Tarde · 14h','Boa tarde.','Verdes e rosa abertos. Luz plena, cores mais saturadas, tela mais viva.',4),
      ('entardecer','Fim de tarde · 18h','Boa tarde.','Coral e âmbar. Quente, mas o prazo continua dito em palavra e número, não em cor.',5),
      ('lago','Noite · 22h','Boa noite.','Azul-lago e lavanda. Fundo escuro poupa a vista; o papel escuro mantém o texto claro.',6)]
cols=''
for key,t,saud,leg,seed in COLS:
    cols+=(f'<div style="width:390px;display:flex;flex-direction:column;gap:10px">'
      f'<div><div style="{HEAD};font-weight:700;font-size:20px;line-height:26px">{t}</div><div style="font-size:14px;line-height:20px;color:#5a5a55">Paleta {PAL[key]["nome"]}</div></div>'
      + phone(key,'s'+key[:3],saud,seed) +
      f'<div style="font-size:14px;line-height:21px;color:#3b3b38">{leg}</div></div>')

# conferência de contraste no gerador
for k in ['nevoa','jardim','entardecer','lago']:
    bad,_=check(None,k); assert not bad,(k,bad)

W=1792
body=(f'<div style="{FRAME.format(w=W)}">'
  + head('Moodboard · A mesma cena, outra hora','Hoje, em quatro luzes','A mesma tela Hoje em quatro horas do dia. A luz muda a cena pintada no topo e o clima das superfícies; o texto continua em papel sólido e passa de 4,5:1 em todas as luzes.',900)
  + f'<div style="display:flex;gap:40px;align-items:flex-start">{cols}</div>'
  + '<div style="font-size:13px;line-height:19px;color:#5a5a55;max-width:900px">Dados de exemplo. A hora do dia é uma ideia a testar: a luz também pode seguir a carga da semana ou ser escolhida pelo aluno. Fontes usadas só como amostra: Fraunces e Hanken Grotesk (veja a prancha Fontes).</div>'
  + '</div>')
H=1360
FONTS=F_BASE+["Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..700","Hanken+Grotesk:wght@400;500;600;700"]
open('/home/claude/moodboard/project/Serie.dc.html','w').write(page('Hoje em quatro luzes',W,H,body,FONTS))
print('ok',len(body))
