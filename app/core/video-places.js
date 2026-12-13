// Local recognition keeps the heard/seen spelling. Never repair a branch from a guess.
const english = /\b(?:[\p{Lu}\d][\p{L}\d'’.-]*\s+){1,5}(?:Station|Shrine|Temple|Park|Market|Gardens?|Castle|Museum|Tower|Observatory|Onsen|Aquarium|Airport|Mall|Outlets?|Hotel|Caf[eé]|Restaurant|Street|Ropeway|Beach|Bus Stop|Bridge|Palace|Zoo|Hall)\b/gu;
const asian = /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー々・A-Z0-9]{1,38}?(?:[駅站]前店|[駅站]|神社|大社|寺|公[園园]|美[術术][館馆]|水族[館馆]|動物園|展望台|天守閣|[温溫]泉|商店街|博物[館馆]|市場|空港|[機机][場场]|本店|支店|カフェ|旅[館馆]|ホテル|城|庭[園园]|朝市|ロープウェイ|食堂|動物園|資料館|水族館|バス停|商場)/gu;
const lead = /今日[は天]?|今天|而家|今朝は?|それから|続いて|次は|まずは?|最後に|電車で|徒歩で|に着いて|で乗り換えて|(?:我哋|我們|我们)?(?:現在|现在)?(?:來到|来到|抵達|抵达|到達|到达|達到|前往|參觀|参观|經過|经过|出發去|搭車到|搭車去)|(?:搭|坐|乘)(?:電車|电车|地鐵|地铁|巴士|公交|新幹線|新干线)(?:去|到|往)?|(?:接著|接着|跟住|然後|然后|下一站)(?:是|再|就)?(?:去|到|往)?|(?:到|去|從|从|在|喺|由|往)(?=[\p{Script=Han}]{1,7}[站駅寺城])/gu;
const noise = /[你妳你們我佢嘅嗰啲這这个個怎麼咁但飛]|\b(?:book|subscribe|start|cleaner|tel|wifi|follow|news|next|sponsored|youtube|sale|download|skip|advertisement|open|closed|ep|day)\b|[?!！？，、]|広告|廣告|广告|出発|到着|停車駅|列車|番線|電車|新幹線|附近|那邊|旁邊|搭車|轉車|好像|景色|[第\d]站|車站|车站|日本東北|[停總总总站下各全此本站]站|(?:係|就是|去咗|就到|到了|可以|喺|好多|們|所以|的是|一個|裡面|喜欢|喜歡|剛才|刚才|大概|因為|因爲)/iu;
const cueWord = /(?:叫做|名叫|名字是|called |named |[Ll]unch at |[Dd]inner at |[Bb]reakfast at |[Vv]isit(?:ing)? |[Ww]elcome to |[Aa]rriv(?:e|ed|ing) at |[Pp]lace: ?|[Ll]ocation: ?|向かうのは|というお店|店名[は:：]?|店名叫|這家叫|这家叫|打卡|第一站是|酒店入住|入住)/iu;
const bareKey = name => name.normalize("NFKC").toLowerCase().replace(/站/g,"駅").replace(/淺/g,"浅").replace(/东/g,"東")
  .replace(/[\s_‘’'\-・.]/gu,"");
function keyFor(name) {
  return bareKey(name).replace(/(ホテル|酒店|飯店|饭店)$/u,"");
}
const generic = /^(?:車站|车站|今天|現在|来|駅|站|神社|お寺|寺|城|ホテル|酒店|商務酒店|空港|飛機場|公[園园]|市場|朝市|カフェ|餐廳|商店街|便利店|本店|分店|溫泉|温泉|美術館|旅館|商場|眺望台|展望台|次の駅|下一站|前一站|上[車车]站|火[車车]站|JR|FREE|PASS|LINE|JAPAN|THE|ATM|DINNER|TODAY|STOP|SHOP|WIFI|SALE|VIEW|MENU|OPEN|HOTEL|TICKET|EXIT|GUIDE|STATION|MUSIC|[a-z]{1,2}\d+)$/iu;
function cleanName(value){
  return value.trim().replace(/^(?:(?:at|from|to|by|today|the|visit|then|next|first|our|we|near|heading to|now|is|arrived|visiting)\s+)+/iu,"")
    .replace(/^[「『"“]|[「」『』"”]$/gu,"").trim();
}

export function discover(text, frame=false) {
  const result=new Map();
  const add=(value,score,type="visit")=>{
    const name=cleanName(value).replace(/^了(?=.+[駅站]$)/u,"");
    if(/^(?:手續|手续|的地方|這裡|这里|お食事処|回城|古城|PREVIEW|CHECK|OFFICIAL|TRAVEL|ADVERTISING)$/iu.test(name) ||
       /(?:大城$|定食$|任城|的地方|拉麵$|好吃|招牌菜|[一二三四]個|手続き)/u.test(name)) return;
    if(name.length<2 || name.length>70 || noise.test(name) || generic.test(name) ||
       /^\d+$/.test(name) || !/[\p{L}]/u.test(name) || /https?:|www\.|@|[<>{}]/iu.test(name)) return;
    const key=keyFor(name);
    if (!key || (result.get(key)?.score??-1)>=score) return;
    result.set(key,{key,name,score,type});
  };
  const plain=text.normalize("NFKC").replace(/[ \t]+/gu," ").trim();
  const lines=plain.split(/\r?\n/gu);
  for (const [i,line] of lines.entries()) {
    if(/^(?:お?食事処|旅館|料理店|喫茶店|居酒屋|菓子処|お食事|焼肉|焼き肉|らーめん|ラーメン|レストラン|カフェ)$/u.test(line) &&
       /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々・]{2,18}$/u.test(lines[i+1]||"")) add(line+" "+lines[i+1],9);
    if(!line || line.length>599) continue;
    for(const match of line.matchAll(english)) add(match[0],7,/Station$/u.test(match[0])?"station":"visit");
    for(const match of line.matchAll(asian)) {
      const raw=match[0],prefix=[...raw.matchAll(lead)].at(-1);
      let name=prefix?raw.slice(prefix.index+prefix[0].length):raw;
      if (match.index>0 && /[站駅寺]/u.test(line[match.index-1])) name=name.replace(/^[へとにやを]/u,"");
      const station=/[站駅]$/u.test(name);
      if (!name || /[站駅].{1,5}[站駅]/u.test(name) || (station && name.length>10) || /到|先去|有的|[嘅的了]$|[號号]車/u.test(name)) continue;
      add(name,station?5:7,station?"station":"visit");
    }

    const named=line.match(cueWord);
    if (named) {
      const tail=line.slice(named.index+named[0].length).split(/[。,.!、」！?，]|(?:附近|旁邊|就係|就是|吃飯|食飯|買嘢|也是|這裡|可以|這家|這間)|\s+(?:for|to|with|in|and|at|today|then)\s+/iu)[0].trim();
      if(tail.length<=44 && tail.split(" ").length<=6 && !result.size) add(tail,8);
    }
    // Mixed-script sign names and venue mentions. Require a venue suffix, a
    // location context, or a repeated Latin logo, never an arbitrary sentence.
    for (const m of line.matchAll(/(?:^|[^A-Za-z])([A-Z][A-Za-z'’.-]{2,28}(?: [A-Z][A-Za-z'’.-]{1,24}){0,2})\s*(酒店|飯店|饭店|大廈|大厦|ビル|ホテル|商場|餐廳|公園|美術館|駅|站|神社)(?:的?(\d{1,3}[樓楼階]))?/gu)) {
      add(m[1]+m[2]+(m[3]||""),8);
    }
    const brand=line.match(/(?:^|[^a-zA-Z])([A-Z][A-Z\d]{3,20}|[A-Z]{1,12}-[A-Z]{3,20})(?=$|[^\w])/u)?.[1];
    const latinBuilding=line.match(/(?:^|去|到|逛|係|是|在)([A-Z] (?:Factory|Museum|Tower|Hall|Park|Market|Center|Village|Plaza|Square|Street))(?=$|\s|[的有])/u);
    if(latinBuilding) add(latinBuilding[1],5,"logo");
    if (brand && (line===brand || /(?:來到|到達|去|觀光|步行|走去|→|抵达|来到|設計是|去了)/u.test(line))) add(brand,4,"logo");
    if (frame && /^(?:[A-Z]-[A-Za-z]{3,20})$/.test(line)) add(line,5,"logo");
    if (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々・]{2,18}$/u.test(line) &&
         /^(?:お食事処|居酒屋|菓子処|らーめん|焼肉|カフェ|旅館|温泉旅館|喫茶店)/u.test(line)) add(line,8);
  }
  return [...result.values()];
}

// Build a shortlist from the whole clip before limiting it. Keep original
// spellings, and keep uncertain transit anchors separate from visits.
export function shortlist(draft) {
  const hits=[],translations=new Map(), ambiguous=new Set();
  // Learn paired scripts from a single bilingual sign, without assuming
  // similar-sounding places are aliases or combining different branches.
  for(const row of draft.frames) for(const line of row.text.split(/\r?\n/u)) {
    if (!/^[\p{Script=Han}\p{Script=Katakana}ー々・]{2,20}\s+[A-Za-z'’ -]{2,38}$/u.test(line.trim())) continue;
    const names=discover(line,true);
    if (names.length!==2 || names[0].type!==names[1].type) continue;
    const englishName=names.find(n=>/^[A-Za-z]/u.test(n.name)),local=names.find(n=>/^\p{Script=Han}/u.test(n.name));
    if (!englishName || !local) continue;
    const key=englishName.key;
    if(translations.has(key)&&translations.get(key)!==local.key) ambiguous.add(key);
    translations.set(key,local.key);
  }
  for (const source of ["speech","frames"]) {
    for (const row of draft[source]) {
      for (const item of discover(row.text,source==="frames")) {
        if(!ambiguous.has(item.key) && translations.has(item.key)) item.key=translations.get(item.key);
        hits.push({...item,source,at:row.seconds,quote:row.text.split("\n").find(s=>keyFor(s).includes(item.key))||row.text.slice(0,120)});
      }
    }
  }
  hits.sort((a,b)=>a.at-b.at);
  const groups=[],last=new Map();
  for (const item of hits) {
    // Singular/plural in a Latin hotel name is a common transcription wobble.
    // Require the same venue type and a simultaneous sign. Keep both spellings.
    const hotel=/(酒店|飯店|饭店|ホテル)$/.test(item.name) && /^[a-z]{4,}$/u.test(item.key);
    const key=hotel ? "hotel/"+item.key.replace(/s$/,"") : item.key;
    let group=last.get(key);
    if (!group || item.at-group.last>180 || (item.key!==group.key && Math.abs(item.at-group.at)>12)) {
      group={key:item.key,at:item.at,score:0,type:item.type,items:[]};
      groups.push(group); last.set(key,group);
    }
    group.items.push(item);
    group.last=item.at;
    group.score=Math.max(group.score,item.score);
  }
  const picks=[];
  for(const group of groups) {
    const speech=group.items.find(x=>x.source==="speech");
    const close=group.items.filter(x=>x.source==="frames" && (!speech || Math.abs(speech.at-x.at)<=15));
    const frame=close.find(x=>bareKey(x.name)===group.key)||close[0];
    const seen=frame||group.items.find(x=>x.source==="frames");
    const paired=!!(speech && frame && speech.key===frame.key);
    const chosen=frame||speech||seen;
    if(group.type==="station" && !paired && group.items.length<2 && draft.durationSeconds>60) continue;
    if(group.type==="logo" && !paired && group.score<6 &&
       !group.items.some(x=>/設計是|來到|来到|観光|觀光|→|往|抵達|is located|visit|located at/iu.test(x.quote))) continue;

    const rank=group.score+(paired?6:0)+Math.min(group.items.length,3);
    const prior=picks.find(p=>p.key===chosen.key && Math.abs(p.at-chosen.at)<360 &&
      (p.type==="station" || group.type==="logo"));
    const pick={name:chosen.name,at:chosen.at,key:chosen.key,rank,type:group.type,
      optional:group.type==="station" && !paired,
      paired,speech,frame,disagree:!!(speech && frame && !paired)};
    if (!prior) picks.push(pick);
    else if(prior.rank<rank) Object.assign(prior,pick);
  }
  const ranked=picks.sort((a,b)=>b.rank-a.rank || a.at-b.at);
  const keep=new Set();
  // Retain the strongest candidate per slice before filling the rest.
  for(let i=0;i<12;i++){
    const best=ranked.find(p=>Math.min(11,Math.floor(12*p.at/draft.durationSeconds))===i);
    if(best) keep.add(best);
  }
  for(const p of ranked)if(keep.size<48)keep.add(p);
  return [...keep].sort((a,b)=>a.at-b.at);
}
