// Shared text field settings. Every text field in the app gets its attributes here.
// iPhone Safari shows an "AutoFill Contact" bar when a field looks like a contact field. It reads the name and id
// attributes and the label. autocomplete="off" alone does not stop it, so the name attribute also must not hold
// a contact word.

const CONTACT = /name|e-?mail|phone|tel|address|street|city|zip|postal|country|company|org/gi;

// A name attribute with no contact word in it: "bin-name" gives "yd-bin-label".
export function fieldName(id) {
  const base = String(id || 'field').replace(CONTACT, 'label');
  return 'yd-' + base;
}

// Attributes for an <input> or <textarea>. `p` are the props of the caller; the caller wins where it sets a value.
export function textProps(p, multi = false) {
  const search = p.type === 'search';
  return {
    type: multi ? undefined : p.type || 'text',
    autoComplete: 'off',
    // A note is prose: spelling help and a capital at the start of a sentence. A short field is a label or a code.
    autoCorrect: multi ? 'on' : 'off',
    autoCapitalize: multi ? 'sentences' : 'off',
    spellcheck: multi,
    enterKeyHint: multi ? 'enter' : search ? 'search' : 'done',
    ...p,
    // An amount has at most 8 characters (12345.67), so a paste of a long text cannot make its field wide.
    maxLength: p.maxLength || (/decimal|numeric/.test(p.inputMode) ? 8 : undefined),
    name: p.name || fieldName(p.id || p['data-testid'] || p['aria-label']),
  };
}
