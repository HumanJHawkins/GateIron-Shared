// THE CONFIRMATION DIALOG: one question naming the thing, its action as the button, and Cancel, on the native
// <dialog>, for every Remove, Delete and Cancel that loses something. Serve it with confirm.css and call
//   GateIronConfirm({ title: 'Remove Pat from Mosier Schools?', action: 'Remove' }).then(function (yes) { ... })
// opts: { title, action, cancel ('Cancel'), text (a line under the title) }. Answers a Promise of true for the action,
// false for Cancel, Escape or a click outside. Cancel has the focus when it opens, so Enter alone loses nothing;
// showModal keeps Tab inside it and the page beneath inert; closed, the focus goes back where it was.
(function (root, api) {
  if (typeof module === 'object' && module.exports) { module.exports = api; } else { root.GateIronConfirm = api.confirm; }
})(typeof self !== 'undefined' ? self : this, (function () {
  'use strict';

  var WORDS = { action: 'Continue', cancel: 'Cancel' };
  var count = 0;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text != null) { e.textContent = text; }
    return e;
  }

  function confirm(opts) {
    var o = opts || {};
    var id = 'gi-confirm-' + (++count);
    var back = document.activeElement;
    var d = el('dialog', 'gi-confirm');
    d.setAttribute('role', 'alertdialog');
    d.setAttribute('aria-labelledby', id + '-title');
    // The box inside fills the dialog, so a click on the dialog itself is a click on the backdrop.
    var box = el('div', 'gi-confirm-box');
    var title = el('h2', 'gi-confirm-title', o.title || '');
    title.id = id + '-title';
    box.appendChild(title);
    if (o.text) {
      var text = el('p', 'gi-confirm-text', o.text);
      text.id = id + '-text';
      d.setAttribute('aria-describedby', text.id);
      box.appendChild(text);
    }
    var row = el('div', 'gi-confirm-actions');
    var yes = el('button', 'btn btn-primary gi-confirm-action', o.action || WORDS.action);
    var no = el('button', 'btn btn-secondary gi-confirm-cancel', o.cancel || WORDS.cancel);
    yes.type = 'button';
    no.type = 'button';
    no.autofocus = true;
    row.appendChild(yes);
    row.appendChild(no);
    box.appendChild(row);
    d.appendChild(box);

    return new Promise(function (resolve) {
      var answer = false;
      yes.addEventListener('click', function () { answer = true; d.close(); });
      no.addEventListener('click', function () { d.close(); });
      d.addEventListener('click', function (e) { if (e.target === d) { d.close(); } });
      d.addEventListener('close', function () {
        d.remove();
        if (back && back !== document.body && back.isConnected && typeof back.focus === 'function') { back.focus(); }
        resolve(answer);
      });
      document.body.appendChild(d);
      d.showModal();
      no.focus();
    });
  }

  return { confirm: confirm, WORDS: WORDS };
})());
