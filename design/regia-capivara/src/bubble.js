/* bubble.js: balão de texto da Régia. role="status", aria-live="polite", nunca recebe foco sozinho,
   some em 4 s + 60 ms por caractere, fecha com toque (botão de 44 px) e com Esc. Até 2 linhas de 60 caracteres. */
(function (G) {
  'use strict';
  const RG = G.CAPY_DATA.regras.balao;

  function wrap(text) {
    // até 2 linhas de até 60 caracteres; corta com reticências se passar
    const words = text.split(/\s+/); const lines = [''];
    for (const w of words) {
      const cur = lines[lines.length - 1];
      if ((cur + ' ' + w).trim().length <= RG.caracteres_por_linha) lines[lines.length - 1] = (cur + ' ' + w).trim();
      else if (lines.length < RG.linhas_max) lines.push(w);
      else { lines[lines.length - 1] = lines[lines.length - 1].slice(0, RG.caracteres_por_linha - 1) + '…'; break; }
    }
    return lines;
  }

  function Bubble(stage, clockNow) {
    this.now = clockNow;
    const el = document.createElement('div');
    el.className = 'capy-bubble';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    el.hidden = true;
    const txt = document.createElement('p'); txt.className = 'capy-bubble-text';
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'capy-bubble-close'; btn.setAttribute('data-touch', '');
    btn.setAttribute('aria-label', 'Fechar o balão'); btn.tabIndex = -1; btn.textContent = '×';
    btn.addEventListener('click', (e) => { e.stopPropagation(); this.close('toque'); });
    el.appendChild(txt); el.appendChild(btn);
    stage.appendChild(el);
    this.el = el; this.txt = txt; this.until = 0; this.onClose = null;
    this._key = (e) => { if (e.key === 'Escape' && !this.el.hidden) this.close('esc'); };
    document.addEventListener('keydown', this._key);
  }
  Bubble.prototype.show = function (text) {
    const lines = wrap(text);
    this.txt.textContent = lines.join('\n');
    const chars = lines.join(' ').length;
    this.dur = Math.min(8000, RG.duracao_base_ms + RG.ms_por_caractere * chars); // nunca mais de 8 s (9.3, item 6)
    this.until = this.now() + this.dur;
    this.el.hidden = false;
    this.el.classList.remove('saindo');
    this.shownAt = this.now();
  };
  Bubble.prototype.close = function (motivo) {
    if (this.el.hidden) return;
    this.el.hidden = true; this.txt.textContent = '';
    if (this.onClose) this.onClose(motivo, this.now() - this.shownAt);
  };
  Bubble.prototype.update = function () {
    if (!this.el.hidden && this.now() >= this.until) this.close('tempo');
  };
  Bubble.wrap = wrap;
  G.CapyBubble = Bubble;
})(window);
