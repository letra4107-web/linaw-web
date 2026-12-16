import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadTs } from './helpers/load-ts.mjs';

test('custom input renders its label, hint, validation, and disabled state accessibly', () => {
  const { CustomInput } = loadTs('src/components/forms/CustomInput.tsx');
  const html = renderToStaticMarkup(createElement(CustomInput, { label: 'Pangalan', hint: 'Ilagay ang buong pangalan.', error: 'Kailangan ang pangalan.', disabled: true, value: '', onChange() {} }));
  assert.match(html, /<label[^>]*for="[^"]+"[^>]*>Pangalan/);
  assert.match(html, /aria-describedby="[^"]+-hint [^"]+-error"/);
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /disabled=""/);
  assert.match(html, /role="alert"/);
});

test('custom calendar marks the selected and current dates and disables dates outside the allowed range', () => {
  const react = {
    useId: () => 'calendar-test',
    useState: initial => [typeof initial === 'function' ? initial() : initial === false ? true : initial, () => {}],
    useRef: () => ({ current: null }),
    useEffect() {},
  };
  const { DateTimePicker } = loadTs('src/components/forms/DateTimePicker.tsx', { react, './SearchableSelect': { SearchableSelect: () => null } });
  const html = renderToStaticMarkup(DateTimePicker({ value: '2026-12-07', onChange() {}, label: 'Petsa', dateOnly: true, minDate: '2026-12-07', maxDate: '2026-12-20', required: true, invalid: true, describedBy: 'date-hint', className: 'calendar-field' }));
  assert.match(html, /class="ll-date calendar-field"/);
  assert.match(html, /aria-required="true"/);
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /aria-describedby="date-hint"/);
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, /aria-current="date"/);
  assert.match(html, /aria-label="2026-12-06"[^>]*disabled=""/);
  assert.match(html, /aria-label="2026-12-21"[^>]*disabled=""/);
  assert.match(html, /Nakaraang buwan/);
  assert.match(html, /Susunod na buwan/);
});

test('searchable dropdown filtering ignores letter case and exposes an empty result cleanly', () => {
  const { filterSelectOptions } = loadTs('src/components/forms/selectOptions.ts');
  const options = [{ value: '1', label: 'Grade 1 NARRA' }, { value: '2', label: 'Grade 2 MANGO' }];
  assert.deepEqual(filterSelectOptions(options, 'narra'), [options[0]]);
  assert.deepEqual(filterSelectOptions(options, 'wala'), []);
});
