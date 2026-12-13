// Shared line icons. An unknown category inherits its income/expense type.
const paths={
 income:'M17 7 7 17 M7 7v10h10',
 expense:'M7 17 17 7 M7 7h10v10',
 salary:'M4 7h16v13H4z M8 7V4h8v3 M4 12h16 M10 12v3h4v-3',
 home:'m3 10 9-7 9 7v10H3z M9 20v-6h6v6',
 food:'M5 3v7a3 3 0 0 0 6 0V3 M8 3v18 M19 3c-4 2-4 9 0 10V3v18',
 transport:'M5 10l2-6h10l2 6 M4 10h16v8H4z M7 14h1 M16 14h1 M6 18v3 M18 18v3',
 shop:'M5 7h14l1 14H4z M9 8V6a3 3 0 0 1 6 0v2',
 utility:'m13 2-8 12h6l-1 8 9-13h-7z',
 health:'M4 5h16v16H4z M9 5V3h6v2 M12 9v8 M8 13h8',
 coffee:'M4 8h12v7a5 5 0 0 1-10 0V8 M16 9h2a3 3 0 0 1 0 6h-2 M4 21h14 M8 3v2 M12 3v2',
 transfer:'M4 7h15l-4-4 M20 17H5l4 4',
 saving:'M4 9h16v11H4z M3 9l2-4h14l2 4 M9 13h6',
 loan:'M3 9l9-5 9 5 M4 20h16 M6 9v8m6-8v8m6-8v8',
 card:'M3 6h18v12H3z M3 10h18 M6 15h4',
 calendar:'M4 6h16v15H4z M8 3v5m8-5v5M4 11h16 M8 15h2m4 0h2',
 month:'M4 20V10m5 10V4m6 16v-8m5 8V7',
 limit:'M4 6h16 M4 12h10 M4 18h12',
 people:'M15 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm-9 11a6 5 0 0 1 12 0',
 plus:'M12 5v14M5 12h14',
 share:'M12 16V3m-4 4 4-4 4 4 M6 11H4v10h16V11h-2',
 folder:'M3 7h7l2 2h9v10H3z',
 help:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M9 9a3 3 0 1 1 4 3c-1 .4-1 1-1 2m0 3h.01',
 check:'m5 12 4 4L19 6',
 close:'M6 6l12 12M18 6 6 18',
 edit:'M5 19l4-.8L19 8l-3-3L6 15z m8-12 3 3',
 undo:'M9 9 4 14l5 5m-5-5h10a5 5 0 0 0 0-10h-1',
 history:'M4 12a8 8 0 1 0 2-5m-2-4v5h5m3 0v5l3 2'
};
export function glyph(kind){
 const path=paths[kind]||paths.expense;
 return `<svg class="entry-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
}
export function entryGlyph(name,type){
 const n=String(name||'').toLowerCase();
 if(type==='transfer')return 'transfer';
 if(type==='in'||type==='income')return /lương|salary|tiền công/.test(n)?'salary':'income';
 if(/trả nợ|trả góp/.test(n))return 'loan';
 if(/cà phê|cafe|café/.test(n))return 'coffee';
 if(/ăn|food|cơm/.test(n))return 'food';
 if(/tiền nhà|thuê nhà|tiền thuê/.test(n))return 'home';
 if(/xăng|tiền xe|đi lại|di chuyển/.test(n))return 'transport';
 if(/mua sắm|shop/.test(n))return 'shop';
 if(/điện|nước|internet/.test(n))return 'utility';
 if(/y tế|thuốc|bệnh/.test(n))return 'health';
 return 'expense';
}
export function badge(kind,tone='neutral'){
 return `<span class="entry-badge" data-tone="${tone}" aria-hidden="true">${glyph(kind)}</span>`;
}
