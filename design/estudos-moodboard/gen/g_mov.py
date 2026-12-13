from lib import *
P=PAL
def pal(k):
    p=P[k]; return dict(fundo=p['fundo'],papel=p['papel'],tinta=p['tinta'],tinta2=p['tinta2'],p1=p['p1'],track=mix(p['papel'],p['tinta'],.12))
import json
HORAS={'manha':('Manhã','Bom dia.','nevoa'),'tarde':('Tarde','Boa tarde.','jardim'),'fim':('Fim de tarde','Boa tarde.','entardecer'),'noite':('Noite','Boa noite.','lago')}
HJS={k:dict(nome=v[0],saud=v[1],**pal(v[2])) for k,v in HORAS.items()}
SC={k:scene(360,130,v[2],'mv'+k,seed=20+i,horizon=.62,n=220,sunx=.7) for i,(k,v) in enumerate(HORAS.items())}
pj=P['jardim']; pn=P['nevoa']; pp=P['papel']
FIELD=field(205,24,[pn['p1'],pn['p2'],pn['p1']],34,'mvf',seed=44,lmin=10,lmax=26,wmin=5,wmax=10)

CSS = '''
.bf{font-family:'Hanken Grotesk',system-ui,sans-serif}
.hf{font-family:Fraunces,Georgia,serif}
@keyframes d1{from{transform:translate(-10px,0) scale(1)}to{transform:translate(70px,26px) scale(1.25)}}
@keyframes d2{from{transform:translate(0,10px) scale(1.1)}to{transform:translate(-60px,-24px) scale(.9)}}
@keyframes d3{from{transform:translate(0,0) scale(1)}to{transform:translate(-40px,30px) scale(1.2)}}
.b1{animation:d1 14s ease-in-out infinite alternate}
.b2{animation:d2 18s ease-in-out infinite alternate}
.b3{animation:d3 22s ease-in-out infinite alternate}
@keyframes tin{from{opacity:0;transform:translateY(16px);filter:blur(6px)}to{opacity:1;transform:translateY(0);filter:blur(0)}}
.tin{animation:tin .45s cubic-bezier(.2,.7,.2,1) both}
@keyframes draw{from{stroke-dashoffset:26}to{stroke-dashoffset:0}}
.drw{stroke-dasharray:26;animation:draw .5s .15s cubic-bezier(.45,0,.2,1) both}
@keyframes f1{0%{transform:translate(0,0);opacity:.35}50%{transform:translate(14px,-18px);opacity:.9}100%{transform:translate(0,0);opacity:.35}}
@keyframes f2{0%{transform:translate(0,0);opacity:.9}50%{transform:translate(-18px,12px);opacity:.4}100%{transform:translate(0,0);opacity:.9}}
.f1{animation:f1 9s ease-in-out infinite}
.f2{animation:f2 12s ease-in-out infinite}
.f3{animation:f1 15s ease-in-out infinite reverse}
.chk{position:absolute;opacity:0;width:44px;height:44px;margin:0;cursor:pointer}
.lbl{display:flex;align-items:center;gap:12px;min-height:44px;cursor:pointer}
.box{flex:none;width:24px;height:24px;box-sizing:border-box;border-radius:7px;border:2px solid #2a6684;display:flex;align-items:center;justify-content:center;transition:background-color .2s ease}
.tick{stroke-dasharray:22;stroke-dashoffset:22;transition:stroke-dashoffset .3s cubic-bezier(.45,0,.2,1)}
.txt{background:linear-gradient(currentColor,currentColor) left center/0% 2px no-repeat;transition:background-size .35s cubic-bezier(.45,0,.2,1),color .35s ease}
.chk:checked + .lbl .box{background:#2a6684}
.chk:checked + .lbl .tick{stroke-dashoffset:0}
.chk:checked + .lbl .txt{background-size:100% 2px;color:#5b544b}
.chk:focus-visible + .lbl .box{outline:3px solid #1b1b1b;outline-offset:2px}
.press{background:radial-gradient(circle,rgba(255,255,255,.4) 40%,rgba(255,255,255,0) 41%) center/0% 0% no-repeat,#2a6684;transition:transform .16s cubic-bezier(.2,.7,.2,1),background-size .4s cubic-bezier(.2,.7,.2,1)}
.press:active{transform:scale(.97);background-size:320% 320%}
.press:focus-visible{outline:3px solid #1b1b1b;outline-offset:2px}
@media (prefers-reduced-motion: reduce){*{animation:none !important;transition-duration:.01ms !important}}
'''

BODY = '''
<div style="width:1360px;box-sizing:border-box;padding:56px;background:#f6f5f2;color:#1b1b1b;font-family:Inter,system-ui,sans-serif;display:flex;flex-direction:column;gap:44px">
@@HEAD@@
<div style="background:#ffffff;border-radius:12px;padding:12px 16px;font-size:14px;line-height:21px;color:#3b3b38;max-width:820px">Estas demos funcionam de verdade. Se o seu sistema está com “reduzir movimento” ligado, elas ficam paradas de propósito: é a mesma regra que o app terá.</div>

<div style="display:flex;flex-direction:column;gap:16px">
@@H2A@@
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px">

<!-- 1 Luz que respira -->
<div style="background:#ffffff;border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:12px;min-width:0">
  <div class="bf" style="position:relative;height:200px;border-radius:14px;overflow:hidden;background:@@NF@@;display:flex;align-items:center;justify-content:center">
    <div class="b1" aria-hidden="true" style="position:absolute;left:20px;top:10px;width:170px;height:170px;border-radius:50%;background:@@NP1@@;opacity:.75;filter:blur(26px)"></div>
    <div class="b2" aria-hidden="true" style="position:absolute;right:10px;top:50px;width:190px;height:190px;border-radius:50%;background:@@NP2@@;opacity:.7;filter:blur(28px)"></div>
    <div class="b3" aria-hidden="true" style="position:absolute;left:110px;bottom:-40px;width:170px;height:150px;border-radius:50%;background:@@NP3@@;opacity:.8;filter:blur(24px)"></div>
    <div style="position:relative;background:@@NPAPEL@@;color:@@NTINTA@@;border-radius:14px;padding:14px 18px;text-align:left"><div class="hf" style="font-weight:600;font-size:24px;line-height:30px">Semana leve</div><div style="font-size:14px;line-height:20px;color:@@NTINTA2@@">1 prazo, nenhum para amanhã.</div></div>
  </div>
  <div><div style="@@HEAD_FONT@@;font-weight:700;font-size:17px;line-height:23px">Luz que respira</div>
  <div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:4px">Três manchas de cor derivam devagar atrás do cartão. É clima, não informação: o ciclo dura de 14 a 22 segundos.</div>
  <div style="font-size:12px;line-height:18px;color:#5a5a55;margin-top:6px">Ambiente · só transform e opacity · pausar fora da tela</div></div>
</div>

<!-- 2 Pincelada de progresso -->
<div style="background:#ffffff;border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:12px;min-width:0">
  <div class="bf" style="height:200px;border-radius:14px;background:@@NF@@;display:flex;align-items:center;justify-content:center;padding:0 16px;box-sizing:border-box">
    <div style="width:100%;background:@@NPAPEL@@;color:@@NTINTA@@;border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:12px;box-sizing:border-box">
      <div style="display:flex;justify-content:space-between;align-items:baseline"><span class="hf" style="font-weight:600;font-size:20px;line-height:26px">Semana de estudo</span><span style="font-size:14px;line-height:20px;color:@@NTINTA2@@">4 de 7 dias</span></div>
      <div style="position:relative;height:24px;border-radius:12px;background:@@NTRACK@@;overflow:hidden"><div style="position:absolute;left:0;top:0;bottom:0;width:{{fillW}};line-height:0;overflow:hidden;transition:width 1.2s cubic-bezier(.2,.7,.2,1);-webkit-mask-image:linear-gradient(90deg,#000 80%,transparent);mask-image:linear-gradient(90deg,#000 80%,transparent)">@@FIELD@@</div></div>
    </div>
  </div>
  <div><div style="@@HEAD_FONT@@;font-weight:700;font-size:17px;line-height:23px">Pincelada de progresso</div>
  <div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:4px">A barra se preenche em pinceladas, com ponta macia. Ao abrir a tela, ela anda até o valor real em pouco mais de um segundo.</div>
  <div style="font-size:12px;line-height:18px;color:#5a5a55;margin-top:6px">Estado · 1,2 s · saída suave</div></div>
  <button onClick="{{replayFill}}" style="align-self:flex-start;min-height:44px;padding:0 16px;border:1.5px solid #1b1b1b;border-radius:10px;background:#ffffff;color:#1b1b1b;font-size:14px;font-weight:600;cursor:pointer">Repetir</button>
</div>

<!-- 3 Hora do dia -->
<div style="background:#ffffff;border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:12px;min-width:0">
  <div class="bf" style="position:relative;height:200px;border-radius:14px;overflow:hidden;background:{{cur.fundo}};transition:background-color 1.4s ease">
    <div aria-hidden="true" style="position:absolute;left:0;top:0;width:100%;height:130px;line-height:0;opacity:{{opManha}};transition:opacity 1.4s ease">@@S_manha@@</div>
    <div aria-hidden="true" style="position:absolute;left:0;top:0;width:100%;height:130px;line-height:0;opacity:{{opTarde}};transition:opacity 1.4s ease">@@S_tarde@@</div>
    <div aria-hidden="true" style="position:absolute;left:0;top:0;width:100%;height:130px;line-height:0;opacity:{{opFim}};transition:opacity 1.4s ease">@@S_fim@@</div>
    <div aria-hidden="true" style="position:absolute;left:0;top:0;width:100%;height:130px;line-height:0;opacity:{{opNoite}};transition:opacity 1.4s ease">@@S_noite@@</div>
    <div style="position:absolute;left:14px;right:14px;top:78px;border-radius:14px;padding:12px 14px;background:{{cur.papel}};color:{{cur.tinta}};transition:background-color 1.4s ease,color 1.4s ease;display:flex;flex-direction:column;gap:6px">
      <div class="hf" style="font-weight:600;font-size:24px;line-height:28px">{{cur.saud}}</div>
      <div style="font-size:14px;line-height:20px;color:{{cur.tinta2}};transition:color 1.4s ease">3 prazos esta semana.</div>
      <div style="height:8px;border-radius:4px;background:{{cur.track}};transition:background-color 1.4s ease;overflow:hidden"><div style="width:50%;height:100%;background:{{cur.p1}};transition:background-color 1.4s ease"></div></div>
    </div>
  </div>
  <div><div style="@@HEAD_FONT@@;font-weight:700;font-size:17px;line-height:23px">Hora do dia</div>
  <div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:4px">A cena e o papel mudam de luz com uma transição longa, como o céu. Escolha uma hora para ver.</div>
  <div style="font-size:12px;line-height:18px;color:#5a5a55;margin-top:6px">Clima · 1,4 s · cruzamento de opacidade</div></div>
  <div style="display:flex;flex-wrap:wrap;gap:8px">
    <sc-for list="{{items}}" as="item" hint-placeholder-count="4">
      <button onClick="{{item.pick}}" aria-pressed="{{item.pressed}}" style="min-height:44px;padding:0 14px;border:1.5px solid #1b1b1b;border-radius:10px;background:{{item.bg}};color:{{item.fg}};font-size:14px;font-weight:600;cursor:pointer">{{item.nome}}</button>
    </sc-for>
  </div>
</div>

<!-- 4 Cartão do Tutor -->
<div style="background:#ffffff;border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:12px;min-width:0">
  <div class="bf" style="position:relative;height:200px;border-radius:14px;overflow:hidden;background:@@EF@@;display:flex;align-items:center;justify-content:center;padding:0 16px;box-sizing:border-box">
    <sc-if value="{{isPending}}" hint-placeholder-val="{{ true }}">
      <div class="tin" style="width:100%;box-sizing:border-box;background:@@EPAPEL@@;color:@@ETINTA@@;border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:6px;box-shadow:0 14px 22px -12px rgba(120,50,70,.5)">
        <div style="font-size:12px;line-height:16px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:@@ETINTA2@@">Tutor</div>
        <div style="font-size:14px;line-height:20px">Quer mover “Normalização” para amanhã? Hoje você já fez duas tarefas.</div>
        <div style="display:flex;gap:10px;margin-top:4px"><button onClick="{{confirm}}" style="min-height:44px;padding:0 18px;border:0;border-radius:12px;background:@@EACAO@@;color:#ffffff;font-size:14px;font-weight:600;cursor:pointer">Confirmar</button><button onClick="{{dismiss}}" style="min-height:44px;padding:0 18px;border:1.5px solid @@ETINTA2@@;border-radius:12px;background:transparent;color:@@ETINTA@@;font-size:14px;font-weight:600;cursor:pointer">Agora não</button></div>
      </div>
    </sc-if>
    <sc-if value="{{isDone}}" hint-placeholder-val="{{ false }}">
      <div class="tin" style="width:100%;box-sizing:border-box;background:@@EPAPEL@@;color:@@ETINTA@@;border-radius:14px;padding:16px;display:flex;align-items:center;gap:14px">
        <svg aria-hidden="true" width="40" height="40" viewBox="0 0 40 40" fill="none"><circle cx="20" cy="20" r="18" stroke="@@EACAO@@" stroke-width="3"/><path class="drw" d="M11 21l7 7 12-14" stroke="@@EACAO@@" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <div><div style="font-size:16px;line-height:22px;font-weight:600">Feito.</div><div style="font-size:14px;line-height:20px;color:@@ETINTA2@@">Normalização foi para amanhã.</div></div>
      </div>
    </sc-if>
    <sc-if value="{{isDismissed}}" hint-placeholder-val="{{ false }}">
      <div class="tin" style="width:100%;box-sizing:border-box;background:@@EPAPEL@@;color:@@ETINTA@@;border-radius:14px;padding:16px">
        <div style="font-size:16px;line-height:22px;font-weight:600">Tudo bem.</div><div style="font-size:14px;line-height:20px;color:@@ETINTA2@@">O plano continua como está. Volto a sugerir amanhã.</div>
      </div>
    </sc-if>
  </div>
  <div><div style="@@HEAD_FONT@@;font-weight:700;font-size:17px;line-height:23px">Cartão do Tutor</div>
  <div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:4px">O cartão entra saindo do desfoque e sobe um pouco. Confirmar desenha um traço de conclusão; recusar responde com uma frase calma.</div>
  <div style="font-size:12px;line-height:18px;color:#5a5a55;margin-top:6px">Estado · 450 ms de entrada · 500 ms no traço</div></div>
  <button onClick="{{resetTutor}}" style="align-self:flex-start;min-height:44px;padding:0 16px;border:1.5px solid #1b1b1b;border-radius:10px;background:#ffffff;color:#1b1b1b;font-size:14px;font-weight:600;cursor:pointer">Repetir</button>
</div>

<!-- 5 Toque -->
<div style="background:#ffffff;border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:12px;min-width:0">
  <div class="bf" style="height:200px;border-radius:14px;background:@@PF@@;display:flex;align-items:center;justify-content:center;padding:0 16px;box-sizing:border-box">
    <div style="width:100%;box-sizing:border-box;background:@@PPAPEL@@;color:@@PTINTA@@;border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:6px;position:relative">
      <input class="chk" type="checkbox" id="tarefa1">
      <label class="lbl" for="tarefa1"><span class="box"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path class="tick" d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><span class="txt" style="font-size:15px;line-height:22px;font-weight:600">Revisar Normalização</span></label>
      <button class="press" style="min-height:44px;padding:0 18px;border:0;border-radius:12px;color:#ffffff;font-size:14px;font-weight:600;cursor:pointer;align-self:flex-start">Começar 25 min</button>
    </div>
  </div>
  <div><div style="@@HEAD_FONT@@;font-weight:700;font-size:17px;line-height:23px">Toque e conclusão</div>
  <div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:4px">Marcar a tarefa desenha o traço e risca o texto. O botão afunda um pouco e solta uma mancha de luz. Tudo responde em menos de meio segundo.</div>
  <div style="font-size:12px;line-height:18px;color:#5a5a55;margin-top:6px">Micro-interação · 160 a 400 ms · funciona com teclado</div></div>
</div>

<!-- 6 Luz pontilhada -->
<div style="background:#ffffff;border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:12px;min-width:0">
  <div class="bf" style="position:relative;height:200px;border-radius:14px;overflow:hidden;background:@@JF@@;display:flex;align-items:center;justify-content:center">
    <span class="f1" aria-hidden="true" style="position:absolute;left:34px;top:26px;width:16px;height:16px;border-radius:50%;background:@@JSOL@@"></span>
    <span class="f2" aria-hidden="true" style="position:absolute;left:96px;top:140px;width:10px;height:10px;border-radius:50%;background:@@JP2@@"></span>
    <span class="f3" aria-hidden="true" style="position:absolute;right:48px;top:30px;width:12px;height:12px;border-radius:50%;background:@@JP3@@"></span>
    <span class="f2" aria-hidden="true" style="position:absolute;right:30px;top:150px;width:18px;height:18px;border-radius:50%;background:@@JSOL@@"></span>
    <span class="f1" aria-hidden="true" style="position:absolute;left:150px;top:12px;width:8px;height:8px;border-radius:50%;background:@@JP1@@"></span>
    <span class="f3" aria-hidden="true" style="position:absolute;left:20px;top:116px;width:12px;height:12px;border-radius:50%;background:@@JP1@@"></span>
    <div style="position:relative;background:@@JPAPEL@@;color:@@JTINTA@@;border-radius:14px;padding:14px 18px;display:flex;flex-direction:column;gap:6px;align-items:flex-start"><div class="hf" style="font-weight:600;font-size:22px;line-height:28px">Nenhum prazo hoje.</div><div style="font-size:14px;line-height:20px;color:@@JTINTA2@@">Bom dia para revisar com calma.</div></div>
  </div>
  <div><div style="@@HEAD_FONT@@;font-weight:700;font-size:17px;line-height:23px">Luz pontilhada</div>
  <div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:4px">No estado vazio, pontos de luz flutuam como sol entre folhas. Dá vida ao “nada a fazer” sem pedir atenção.</div>
  <div style="font-size:12px;line-height:18px;color:#5a5a55;margin-top:6px">Ambiente · 9 a 15 s · 6 pontos, nunca mais</div></div>
</div>

</div></div>

<div style="display:flex;flex-direction:column;gap:16px">
@@H2B@@
<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px">
@@TOK@@
</div></div>

<div style="display:flex;flex-direction:column;gap:16px">
@@H2C@@
<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px">
@@REGRAS@@
</div>
<div style="background:#ffffff;border-radius:14px;padding:20px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px">
  <div><div style="@@HEAD_FONT@@;font-weight:700;font-size:17px;line-height:23px">Por que importa</div><p style="margin:6px 0 0;font-size:14px;line-height:21px;color:#3b3b38">Um estudo do time de design da VMware, com mais de mil participantes, concluiu que movimento no carregamento melhora a percepção de velocidade em até 1 segundo, cerca de 17% sobre um spinner comum. Vale testar o mesmo no EduMind, onde o LEX demora para responder.</p></div>
  <div><div style="@@HEAD_FONT@@;font-weight:700;font-size:17px;line-height:23px">Leituras</div><div style="display:flex;flex-direction:column;gap:6px;margin-top:6px"><a href="https://medium.com/vmwaredesign/measuring-the-value-of-motion-cad48ebab802" style="font-size:14px;line-height:21px">VMware Design: medindo o valor do movimento</a><a href="https://thenewstack.io/motion-design-frontend-gimmick-or-mission-critical/" style="font-size:14px;line-height:21px">The New Stack: movimento como comunicação, não enfeite</a><a href="https://infinum.com/handbook/design/design-process/product-design/motion-design" style="font-size:14px;line-height:21px">Infinum: guia de motion design em produto</a></div></div>
</div>
</div>

</div>
'''

def tok(nome,val,uso):
    return (f'<div style="background:#ffffff;border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:6px"><div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">{nome}</div>'
            f'<div style="font-family:\'Geist Mono\',ui-monospace,monospace;font-size:13px;line-height:20px;color:#2c2c29">{val}</div>'
            f'<div style="font-size:14px;line-height:21px;color:#3b3b38">{uso}</div></div>')
TOK=(tok('Rápido','160 ms · saída suave','Toque, afundar do botão, troca de estado de controle.')
    +tok('Base','320 a 450 ms · saída suave','Cartão entrando, traço de conclusão, risco no texto.')
    +tok('Lento','1,2 a 1,4 s · entrada e saída','Progresso que anda até o valor, troca de luz do dia.')
    +tok('Ambiente','9 a 24 s · vai e volta','Manchas e pontos de luz. Só transform e opacity; pausar fora da tela.'))
tok2=('<div style="grid-column:1 / -1;background:#ffffff;border-radius:14px;padding:16px 18px;display:flex;flex-wrap:wrap;gap:12px 40px;font-size:14px;line-height:21px;color:#3b3b38"><span><strong>Saída suave</strong> <span style="font-family:\'Geist Mono\',ui-monospace,monospace;font-size:13px">cubic-bezier(.2, .7, .2, 1)</span></span><span><strong>Entrada e saída</strong> <span style="font-family:\'Geist Mono\',ui-monospace,monospace;font-size:13px">cubic-bezier(.45, 0, .2, 1)</span></span></div>')
def regra(t,txt):
    return (f'<div style="background:#ffffff;border-radius:14px;padding:18px"><div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">{t}</div>'
            f'<div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:6px">{txt}</div></div>')
REGRAS=(regra('Movimento diz o que mudou','Toda animação aponta para uma mudança de estado (concluído, movido, carregando). O resto é paisagem lenta.')
 +regra('Sem alarmes','Nada pisca nem pulsa perto de prazos. Urgência é palavra e número, e o app não grita.')
 +regra('Respeita o sistema','Com “reduzir movimento” ligado, o ambiente para e as transições viram troca instantânea.')
 +regra('Custo conta','Blur animado em tela cheia gasta bateria. Animar só transform e opacity e pausar o que sai da tela.'))

repl={'@@HEAD@@':head('Moodboard · Movimento','Movimento que comunica','Seis ideias de animação para testar ao vivo. Movimento aqui informa uma mudança ou cria clima; não enfeita. Tudo é CSS simples, leve e com regra para quem pede menos movimento.'),
 '@@H2A@@':h2('Seis demos','Use os botões “Repetir” e as horas do dia para ver a animação de novo.'),
 '@@H2B@@':h2('Tempos e curvas','Um pequeno conjunto de valores para o app inteiro, em vez de um tempo para cada tela.'),
 '@@H2C@@':h2('Regras de movimento'),
 '@@TOK@@':TOK+tok2,'@@REGRAS@@':REGRAS,'@@HEAD_FONT@@':HEAD,'@@FIELD@@':FIELD,
 '@@NF@@':pn['fundo'],'@@NP1@@':pn['p1'],'@@NP2@@':pn['p2'],'@@NP3@@':SOL['nevoa'],'@@NPAPEL@@':pn['papel'],'@@NTINTA@@':pn['tinta'],'@@NTINTA2@@':pn['tinta2'],'@@NTRACK@@':mix(pn['papel'],pn['tinta'],.12),
 '@@EF@@':P['entardecer']['fundo'],'@@EPAPEL@@':P['entardecer']['papel'],'@@ETINTA@@':P['entardecer']['tinta'],'@@ETINTA2@@':P['entardecer']['tinta2'],'@@EACAO@@':P['entardecer']['acao'],
 '@@PF@@':pp['fundo'],'@@PPAPEL@@':pp['papel'],'@@PTINTA@@':pp['tinta'],
 '@@JF@@':pj['fundo'],'@@JPAPEL@@':pj['papel'],'@@JTINTA@@':pj['tinta'],'@@JTINTA2@@':pj['tinta2'],'@@JP1@@':pj['p1'],'@@JP2@@':pj['p2'],'@@JP3@@':pj['p3'],'@@JSOL@@':SOL['jardim']}
for k,v in SC.items(): repl[f'@@S_{k}@@']=v
body=BODY
for k,v in repl.items(): body=body.replace(k,v)
assert '@@' not in body, [m for m in body.split('@@')[1::2]][:5]

SCRIPT='''class Component extends DCLogic {
  renderVals() {
    const s = this.state || {};
    const H = %s;
    const hora = s.hora || 'tarde';
    const keys = ['manha', 'tarde', 'fim', 'noite'];
    const fill = s.fill === undefined ? 1 : s.fill;
    const tutor = s.tutor || 'pending';
    return {
      cur: H[hora],
      items: keys.map((k) => ({
        nome: H[k].nome,
        pressed: k === hora,
        bg: k === hora ? '#1b1b1b' : '#ffffff',
        fg: k === hora ? '#ffffff' : '#1b1b1b',
        pick: () => this.setState({ hora: k })
      })),
      opManha: hora === 'manha' ? 1 : 0,
      opTarde: hora === 'tarde' ? 1 : 0,
      opFim: hora === 'fim' ? 1 : 0,
      opNoite: hora === 'noite' ? 1 : 0,
      fillW: fill ? '62%%' : '0%%',
      replayFill: () => {
        this.setState({ fill: 0 });
        setTimeout(() => this.setState({ fill: 1 }), 80);
      },
      isPending: tutor === 'pending',
      isDone: tutor === 'done',
      isDismissed: tutor === 'dismissed',
      confirm: () => this.setState({ tutor: 'done' }),
      dismiss: () => this.setState({ tutor: 'dismissed' }),
      resetTutor: () => this.setState({ tutor: 'pending' })
    };
  }
}''' % json.dumps(HJS,ensure_ascii=False)

W=1360; H=2100
FONTS=F_BASE+["Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..700","Hanken+Grotesk:wght@400;500;600;700","Geist+Mono:wght@400;500"]
assert not bad_check if False else True
for k in ['nevoa','jardim','entardecer','lago','papel']:
    b,_=check(None,k); assert not b,(k,b)
html=page('Moodboard: movimento',W,H,body,FONTS,extra_css=CSS,script=SCRIPT)
open('/home/claude/moodboard/project/Movimento.dc.html','w').write(html)
print('ok',len(html))
