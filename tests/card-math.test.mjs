import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateCard,nextCardDate,cardTerms } from '../card-math.js';
const base={mode:'split',balance:12500000,monthlyFee:250000,totalFee:600000,months:6,first:'2027-01-31'};

test('Đáo hạn chỉ tính phí; trả góp tính cả gốc nhưng so sánh phí riêng',()=>{
  const a=estimateCard({...base,mode:'fee',totalFee:undefined});
  assert.equal(a.total,1500000);
  assert.equal(estimateCard({...base,mode:'fee',balance:2,months:60}).rows.at(-1).left,2);
  assert(a.rows.every(r=>r.left===base.balance&&r.paid===base.monthlyFee&&r.principal===0));
  const b=estimateCard(base);
  assert.equal(b.firstDifference,1933333);
  assert.equal(b.feeDifference,-900000);
  assert.equal(b.total,13100000);
  assert.equal(b.rows.at(-1).paid,2183335);
  assert.deepEqual(b.rows.slice(0,3).map(r=>r.date),['2027-01-31','2027-02-28','2027-03-31']);
});
test('Từng kỳ đúng đến đồng; đưa phần lẻ cả gốc và phí về kỳ cuối',()=>{
  for(const months of [1,...cardTerms,17,18,24,60])for(const totalFee of [0,1,100001,9900000]){
    const s=estimateCard({...base,months,totalFee,balance:12000001});
    for(const [key,value] of [['principal',12000001],['fee',totalFee],['paid',12000001+totalFee]]){
      assert.equal(s.rows.reduce((n,r)=>n+r[key],0),value);
    }
    assert.equal(s.rows.at(-1).left,0);
    assert.equal(s.feeDifference,totalFee-250000*months);
  }
});
test('Giữ ngày hẹn gốc qua tháng ngắn; kỳ đã trả hoặc quá hạn bắt đầu từ tháng sau',()=>{
  assert.equal(nextCardDate('2027-12-25',25,false),'2027-12-25');
  assert.equal(nextCardDate('2027-12-25',25,true),'2028-01-25');
  assert.equal(nextCardDate('2027-12-26',25,false),'2028-01-25');
  const first=nextCardDate('2028-02-10',31,false);
  assert.equal(first,'2028-02-29');
  assert.equal(estimateCard({...base,first,day:31}).rows[1].date,'2028-03-31');
});
test('Không hiểu mức phí chưa biết là 0, không chấp nhận ngày hoặc số tiền sai',()=>{
  for(const fields of [{monthlyFee:null},{totalFee:undefined},{totalFee:NaN},{totalFee:-1},{mode:'cash'},
    {months:0},{months:61},{months:5.1},{balance:3},{first:'2027-02-29'},{first:'9999-12-31'},{balance:Number.MAX_SAFE_INTEGER},
    {monthlyFee:Number.MAX_SAFE_INTEGER},{totalFee:0.5},{balance:1.1}]){
    assert.throws(()=>estimateCard({...base,...fields}));
  }
});
