// Ambient "lava lamp" background: a few soft blobs in the business-card palette that slowly drift,
// overlap and turn behind the header, so the blues and orange shift around instead of sitting still.
// All the motion lives in CSS (.bg-lava in style.css) and uses only transforms, so it stays cheap on
// phones. This file just drops the blob layer into the page.
(() => {
  if (document.querySelector('.bg-lava')) return;
  const layer = document.createElement('div');
  layer.className = 'bg-lava';
  layer.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 5; i++) layer.append(document.createElement('span'));
  document.body.prepend(layer);
})();
