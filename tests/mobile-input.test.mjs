import {test} from 'node:test';
import assert from 'node:assert/strict';

globalThis.window={};
const {fmtInput,parseDong,getInputVal,setInputFmt}=await import('../ui-utils.js');

test('whole đồng: Vietnamese paste is exact; shorthand, fractions and unsafe integers are not guesses',()=>{
  for(const text of ['50000','50.000','50.000,00 ₫','50 000 VND','50\u00a0000 đ',' 50000đ ']){
    assert.equal(parseDong(text),50000,text);
  }
  assert.equal(parseDong('1.250.000,00 ₫'),1250000);
  assert.equal(parseDong('0'),0);
  assert.equal(parseDong(''),0);
  for(const text of ['50k','50.00','1.2.3','50,000','1.250.000,01 ₫','-50.000','50000 + 10','1e6','9007199254740992']){
    assert(Number.isNaN(parseDong(text)),text);
  }
});

test('the real amount field handles typing, deletion, paste and recovery without stale values',()=>{
  const fields={};
  const field={id:'txn-amount',value:'',dataset:{},setAttribute(){},after(hint){fields[hint.id]=hint;}};
  fields['txn-amount']=field;
  const save=fields['txn-save']={};
  globalThis.document={getElementById:id=>fields[id],createElement:()=>({setAttribute(){}})};
  try{
    for(const data of '1234567'){
      field.value+=data;fmtInput(field,{inputType:'insertText',data});
    }
    assert.equal(field.value,'1.234.567');
    field.value=field.value.slice(0,-1);fmtInput(field,{inputType:'deleteContentBackward'});
    assert.equal(field.value,'123.456');
    field.value='50.000,00 ₫';fmtInput(field,{inputType:'insertFromPaste'});
    assert.equal(getInputVal('txn-amount'),50000);
    assert.equal(save.textContent,'Lưu 50.000đ');
    field.value='50k';fmtInput(field,{inputType:'insertFromPaste'});
    assert.equal(save.disabled,true);
    assert(Number.isNaN(getInputVal('txn-amount')));
    assert.equal(field.value,'50k');
    setInputFmt('txn-amount',0);
    assert.equal(save.disabled,false);
    assert.equal(getInputVal('txn-amount'),0);
    assert.equal(getInputVal('missing-optional-field'),0);
    for(const data of '50000,00'){
      field.value+=data;fmtInput(field,{inputType:'insertText',data});
    }
    assert.equal(getInputVal('txn-amount'),50000);
  }finally{delete globalThis.document;}
});
