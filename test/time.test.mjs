import {test} from 'node:test'
import assert from 'node:assert/strict'
import {browserClock} from '../ui/time.mjs'

for (const [zone,wall,expected] of [
  ['Asia/Shanghai','2030-01-05T09:15',['2030-01-05T01:15:00Z']],
  ['America/New_York','2027-03-14T02:30',[]],
  ['America/New_York','2027-11-07T01:30',['2027-11-07T05:30:00Z','2027-11-07T06:30:00Z']],
  ['Australia/Lord_Howe','2027-04-04T01:45',['2027-04-03T14:45:00Z','2027-04-03T15:15:00Z']],
  ['Asia/Kathmandu','2028-02-29T08:01:10',['2028-02-29T02:16:10Z']],
  ['UTC','2027-02-29T12:00',[]]
]) test('browser wall clock '+zone+' '+wall,()=>{
  const prior=process.env.TZ
  process.env.TZ=zone
  try {
    const clock=browserClock()
    const actual=clock.choices(wall)
    assert.deepEqual(actual.map(v=>v.value),expected)
    for(const instant of expected)assert.ok(clock.local(instant).startsWith(wall))
  } finally { if(prior===undefined)delete process.env.TZ;else process.env.TZ=prior }
})
