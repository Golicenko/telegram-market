const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {validateParameters,resultPresentation,statusText,MAX_JSON_BYTES}=require('../js/game-services.js');
test('JSON validation bounds UTF-8 bytes and never echoes private parser fragments',()=>{
 assert.deepEqual(validateParameters({garage_json:'{"cars":[]}'}),{garage_json:'{"cars":[]}'});
 assert.throws(()=>validateParameters({}),/Добавьте JSON/);assert.throws(()=>validateParameters({garage_json:'null'}),/объект или список/);
 const broken='{"password":"DO_NOT_ECHO"';assert.throws(()=>validateParameters({garage_json:broken}),error=>!error.message.includes('DO_NOT_ECHO')&&/Не удалось прочитать/.test(error.message));
 assert.throws(()=>validateParameters({expected_json:JSON.stringify({cars:'я'.repeat(MAX_JSON_BYTES/3)}),actual_json:JSON.stringify({cars:'я'.repeat(MAX_JSON_BYTES/3)})}),/2 МБ/);
});
test('result renderer accepts only offline result schemas, never arbitrary credential keys',()=>{
 const result=resultPresentation({kind:'garage_inspect',readonly:true,source:'uploaded_json',cars_count:1,email:'PRIVATE_EMAIL',password:'PRIVATE_PASSWORD',cars:[{car_id:'5',name:'BMW',has_vinyl:true,password:'PRIVATE_CAR_PASSWORD'}]});
 assert.deepEqual(result.cars,[{car_id:'5',name:'BMW',vinyl:true}]);assert(!JSON.stringify(result).includes('PRIVATE_'));
 assert.equal(resultPresentation({kind:'account_login',password:'PRIVATE_PASSWORD'}),null);assert.equal(resultPresentation({kind:'garage_inspect',readonly:false,source:'uploaded_json'}),null);
 const comparison=resultPresentation({kind:'garage_compare',readonly:true,source:'uploaded_json',exact_match:false,expected_car_count:2,actual_car_count:1,missing_car_count:1,unmatched_expected_car_records:1,unexpected_actual_car_records:0,credentials:{password:'PRIVATE'}});
 assert.equal(comparison.metrics.length,5);assert(!JSON.stringify(comparison).includes('PRIVATE'));assert.match(comparison.summary,/не проверка игрового аккаунта/);
});
test('service status distinguishes confirmed success, released reserve and review',()=>{
 assert.equal(statusText('succeeded'),'Завершено');assert.match(statusText('review_required'),/проверка/);assert.match(statusText('failed_released'),/резерв освобождён/);assert.equal(statusText('untrusted'),'Статус уточняется');
});
test('service frontend stores only request UUID and uses server quote/funding/role authority',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../js/game-services.js'),'utf8');
 assert.match(source,/localStorage\.setItem\(storageKey\(code\), id\)/);assert.doesNotMatch(source,/localStorage\.setItem[^\n]*JSON\.stringify/);
 assert.match(source,/operations\/by-request/);assert.match(source,/quote_fingerprint: quote\.quote_fingerprint/);assert.match(source,/quote\.admin_free === true/);assert.doesNotMatch(source,/user\.role\s*===/);
 assert.match(source,/pollReads < 40/);assert.match(source,/!document\.hidden/);
 assert.match(source,/password\.type = "password"/);assert.match(source,/password\.value = ""/);assert.match(source,/connections\/by-request/);
});
test('network result rendering uses only server-verified public fields',()=>{
 const result=resultPresentation({kind:'cpm1_profile',source:'game_server',verified:true,profile_name:'Player',game_id:'AB1',game_money:20,game_coins:3,password:'NEVER_RENDER',auth:'NEVER_RENDER'});
 assert.equal(result.metrics.length,2);assert(!JSON.stringify(result).includes('NEVER_RENDER'));assert.match(result.summary,/AB1/);
 assert.equal(resultPresentation({kind:'cpm1_profile',source:'game_server',verified:false,password:'NEVER_RENDER'}),null);
 const garage=resultPresentation({kind:'garage_inspect',source:'game_server',readonly:true,cars_count:0,cars:[]});assert.equal(garage.metrics[0][1],0);
});
