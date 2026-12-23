(() => {
  // One logical pixel per cell. Scale only the finished framebuffer.
  function drawOrbit(canvas) {
    const ctx = canvas.getContext("2d");
    function block(x, y, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    }
    const white = "#fff4cb", mint = "#70ffe1";
    ["#161338","#231958","#40237b","#7339a1","#c458aa","#fc878d"].forEach(
      (color, i) => block(0, [0,8,17,23,28,32][i], 144, 42, color)
    );
    for (let i = 0; i < 60; i++) {
      block(i * 41 % 144, (i * i + 3 * i) % 27, 1, 1, i % 3 ? "#9179cb" : white);
    }
    for (const [x,y] of [[9,14],[49,7],[86,16],[130,6]]) {
      block(x-1,y,3,1,white);
      block(x,y-2,1,5,white);
    }
    // Ringed planet, with the near half of the ring crossing its face.
    function ring(start, end) {
      for (let x = start; x < end; x++) {
        block(x, 17 - Math.floor((x-110)/4), 1, 2, white);
      }
    }
    ring(91,130);
    for (let y = -11; y <= 11; y++) {
      const r = Math.floor(Math.sqrt(128-y*y));
      block(110-r,15+y,2*r+1,1,["#ffe89c","#ffae79","#ff8589","#eb5b91","#a94091"][Math.floor((y+11)/5)]);
    }
    ring(96,125);
    for (let x = 0; x < 144; x++) {
      const ridge = Math.round(31+4*Math.sin(x/9)+2*Math.cos(x/3));
      block(x,ridge,1,18,"#543187");
      block(x,Math.round(36+3*Math.cos(x/7)),1,12,"#271953");
      block(x,Math.min(39,32+Math.floor(Math.abs(x-30)/4)),1,12,"#100f2e");
    }
    // Pocket astronaut with a reflective visor and a tiny heart beacon.
    const palette = {x:"#100f2e",w:white,s:"#a399ea",m:mint,b:"#3465ad",p:"#ff5787"};
    [
      "....xxxxxxx", "...xwwwwwwwx", "..xwsxxxxxxx", "..xwxmmmmmbbx",
      "..xwxmwmbbxxx", "..xwxbbxxxxxx", "..xsxxxxxxxxx",
      "..xsswwwwwwx", ".xxxssssssx", "xssxwwwwwsxx", "xbxwsxppxswsx",
      "xbxwsxmmxssx", "xssxxwwwwsx", ".xxxssssssx", "...xwwxxwwx",
      "..xsssxxsssx", "..xxxxxxxxxx"
    ].forEach((row,y) => [...row].forEach((c,x) => {
      if (palette[c]) block(24+x,16+y,1,1,palette[c]);
    }));
    ["pp.pp","ppppp","ppppp",".ppp.","..p.."].forEach((row,y) =>
      [...row].forEach((c,x) => { if (c==="p") block(39+x,12+y,1,1,palette.p); })
    );
  }

  const styles = `
    .console {
      --ink:#211940; --mint:#86ffda; --pink:#ff91be;
      box-sizing:border-box; padding:16px; color:#faf6ff; color-scheme:dark;
      background:linear-gradient(135deg,#564586,#373066 65%,#362956);
      border:3px solid #17132d; border-radius:19px 19px 40px 19px;
      box-shadow:inset 0 3px #9987ce,inset 0 -5px #261d4a;
      font:14px/1.4 system-ui,sans-serif; text-align:left;
    }
    * {box-sizing:border-box}
    header,.row,footer {display:flex;align-items:center;gap:12px}
    header,footer {justify-content:space-between}
    h1,legend,footer,button,.format label {font:bold 13px monospace;letter-spacing:1px;text-transform:uppercase}
    h1 {margin:0;font-size:16px;text-shadow:2px 2px #21183c}
    h1:before {content:"";display:inline-block;width:7px;height:7px;margin:0 9px 2px 0;background:var(--mint);box-shadow:0 0 9px #63ffcb}
    canvas {display:block;width:100%;height:auto;image-rendering:pixelated;border:6px solid #191530;border-radius:9px;box-shadow:0 2px #9180bc;margin:12px 0}
    .row>label,button {flex:1}
    label,legend {font-weight:600;color:#eee5ff}
    input[type=text],textarea {display:block;width:100%;border:2px solid #1b1535;border-radius:7px;background:#191635;color:#fff;padding:9px;margin-top:4px;font:14px system-ui}
    textarea {resize:vertical;height:clamp(90px,19vh,200px);font:13px/1.5 monospace;color:#c8ffed}
    ::placeholder {color:#b2aacd}
    fieldset {border:0;padding:0;margin:14px 0;display:flex;align-items:center;gap:5px}
    legend {float:left;padding:8px 12px 0 0}
    .format input {position:absolute;opacity:0;width:1px}
    .format label,button {cursor:pointer;padding:9px 14px;border-radius:8px;background:var(--ink);text-align:center}
    input:checked+label {background:var(--mint);color:var(--ink)}
    button {border:2px solid #17132d;box-shadow:0 4px #18132f,inset 0 3px #ffffff52;color:var(--ink);background:#cfbdff;min-height:38px}
    button.primary {background:var(--pink)}
    button:hover,.format label:hover {filter:brightness(1.12)}
    button:active {transform:translateY(3px);box-shadow:0 1px #18132f}
    button:disabled {opacity:.65;cursor:wait}
    .console:focus {outline:none}
    :focus-visible,.format input:focus-visible+label {outline:3px solid #ffe599;outline-offset:2px}
    #ce-close {flex:none;padding:0;width:30px;min-height:27px;border-radius:50%;font-size:18px}
    .format label {padding:8px}
    .options {margin:10px 0 14px;font-size:13px}
    .options [hidden] {display:none}
    .options summary {cursor:pointer;color:var(--mint);padding:5px 0}
    .options select {font:inherit;background:var(--ink);color:#eee5ff;border:1px solid var(--mint);border-radius:5px;padding:4px}
    .options label {display:block;cursor:pointer;padding:3px 0}
    .options input {accent-color:var(--mint);vertical-align:middle}
    #ce-options {padding-left:20px;border-left:2px solid var(--pink)}
    .actions {margin:0 0 17px}
    b {display:inline-block;background:var(--ink);color:white;padding:3px 6px;border-radius:50%;margin-right:6px}
    .status,.debug {font:12px/1.5 monospace;overflow-wrap:anywhere;color:var(--mint);margin:9px 0}
    .status[data-error=true] {color:#ffccd6}
    .debug {white-space:pre-wrap;color:#e9defe}
    summary {cursor:pointer}
    footer {color:#d7cbff;font-size:11px;margin:12px 8px 4px 0}
    footer:after {content:"";width:54px;height:17px;transform:skew(-21deg);background:repeating-linear-gradient(90deg,#211a42 0 5px,transparent 5px 10px)}
    @media (max-width:360px) {
      h1 {font-size:13px}
      .row {gap:6px}
      button {padding:8px 5px;font-size:12px}
      .row>label,input {min-width:0}
    }
  `;

  function decorate(panel) {
    const style = document.createElement("style");
    style.textContent = styles;
    panel.prepend(style);
    const canvas = document.createElement("canvas");
    canvas.width = 144;
    canvas.height = 42;
    canvas.setAttribute("aria-hidden", "true");
    panel.querySelector("header").after(canvas);
    drawOrbit(canvas);
    const footer = document.createElement("footer");
    footer.textContent = "✚  Orbit  /  Local save";
    panel.append(footer);
  }
  globalThis.__conversationExporterUI = { decorate };
})();
