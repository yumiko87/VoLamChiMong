// Values/durations from resolved-data/original-mall.json. No guessed effects.
const rules = Object.freeze({
  2014: { duration:10000, resource:'hp', amount:30000 },
  2015: { duration:10000, resource:'mp', amount:30000 },
  2016: { duration:10000, resource:'pp', amount:1000 },
  2018: { duration: 180000 },
  2019: { duration: 180000 },
  2020: { duration: 180000 },
  2021: { duration: 180000 },
  1101: { duration: 3600000 },
  1102: { duration: 3600000 },  // Chân Khí x2 (1h)
  1103: { duration: 3600000 },  // Exp Thú Cưỡi x2 (1h)
  1111: { duration: 1800000 },  // Liên Trảm Đơn (30m)
  1216: { duration: 3600000 },  // Kinh Nghiệm Đơn x5 (1h)
  1015: { duration: 3600000 },  // Bùa Bế Quan (1h)
  80000: { duration: 604800000 }, // Võ Lâm Lệnh (Tuần)
});
function active(role,id,now=Date.now()) {return (role.combat?.effects?.[id]?.until || 0)>now;}
const THIEN_PHU_BASE = Object.freeze({
  1: { atk: 20 },
  2: { def: 15 },
  3: { crit: 10 },
  4: { dodge: 10 },
  5: { hp: 200 },
  6: { pp: 30 },
  7: { mp: 30 },
});
const HON_VUC_BONUSES = Object.freeze({
  80003197: { atk: 80 },
  80003198: { def: 60 },
  80003199: { crit: 50 },
  80003200: { hp: 1000 },
});
const HIDDEN_SET_BONUSES = Object.freeze({
  thancung: { atk: 128, def: 128, hp: 1288 },
  dandien: { atk: 1500, def: 750, hp: 588 },
  batquai: { atk: 100, def: 100, hp: 1000 },
  docco: { atk: 999, def: 999, hp: 999, mp: 999, crit: 99, dodge: 99 },
});

function kyngoBonuses(role) {
  const b = { atk: 0, def: 0, hp: 0, mp: 0, pp: 0, crit: 0, dodge: 0 };
  if (!role) return b;
  // Hồn Hoàn level + Hồn Vực + Hồn Cốt
  const hh = role.honhoan;
  if (hh) {
    const lv = Math.max(0, Math.min(100, hh.lv | 0));
    b.atk += lv * 2;
    b.def += lv * 2;
    b.hp += lv * 20;
    b.crit += lv;
    b.dodge += lv;
    const hv = HON_VUC_BONUSES[hh.skill];
    if (hv) for (const [k, v] of Object.entries(hv)) b[k] += v;
  }
  const inlaid = role.kyngo?.honCotInlaid;
  if (inlaid && typeof inlaid === 'object') {
    for (let pos = 1; pos <= 6; pos++) {
      if (inlaid[pos]) { b.atk += 20; b.hp += 150; }
    }
  }
  // Lục Long + Kim Phụng Điêu
  const ll = role.luclong;
  if (ll) {
    if (ll.long) { b.atk += 120; b.crit += 60; }
    if (ll.dieu) { b.def += 90; b.hp += 800; }
  }
  // Thiên Phú inlaid runes
  const tp = role.thienphu;
  if (tp && Array.isArray(tp.inlay)) {
    for (const o of tp.inlay) {
      if (!o || !o.he) continue;
      const base = THIEN_PHU_BASE[o.he];
      const tier = Math.max(1, Number(o.loai) || Number(o.tang) || 1);
      if (base) for (const [k, v] of Object.entries(base)) b[k] += v * tier;
    }
  }
  // Bí kíp mới — Thuộc tính ẩn
  const sets = role.kyngo?.hiddenSets;
  if (sets && typeof sets === 'object') {
    for (const [key, bonus] of Object.entries(HIDDEN_SET_BONUSES)) {
      if (sets[key]) for (const [k, v] of Object.entries(bonus)) b[k] += v;
    }
  }
  return b;
}

function modify(role,s,now=Date.now()) {
  if(active(role,2018,now))s.atk=Math.floor(s.atk*1.1);
  if(active(role,2019,now)){s.hp=Math.floor(s.hp*1.1);s.mp=Math.floor(s.mp*1.1);s.pp+=50;}
  if(active(role,2020,now))s.def=Math.floor(s.def*1.1);
  if(active(role,2021,now)){s.crit=Math.floor(s.crit*1.1);s.dodge=Math.floor(s.dodge*1.05);}
  const vb=role.v2Bonuses;
  if(vb){
    s.atk+=(vb.atk||0);s.def+=(vb.def||0);s.hp+=(vb.hp||0);
    s.mp+=(vb.mp||0);s.crit+=(vb.crit||0);s.dodge+=(vb.dodge||0);
  }
  const kb=kyngoBonuses(role);
  s.atk+=kb.atk;s.def+=kb.def;s.hp+=kb.hp;s.mp+=kb.mp;s.pp+=kb.pp;s.crit+=kb.crit;s.dodge+=kb.dodge;
  return s;
}
function expMultiplier(role,now=Date.now()) {
  if(active(role,1216,now))return 5;
  return active(role,1101,now)?2:1;
}
function create({effects,stats,mana,save,now=Date.now}) {
  function use(ws,item,def,desc,count,notice) {
    const rule=rules[item.id];if(!rule)return false;
    if(!ws.ready||!ws.entity){notice('Hãy đợi nhân vật vào bản đồ.');return true;}
    if(count!==1){notice('Mỗi lần chỉ dùng một thuốc buff.');return true;}
    if(active(ws.role,item.id,now())){notice('Hiệu quả này vẫn còn, chưa cần dùng thêm.');return true;}
    const r=ws.role,max=stats(r);
    if((r.combat.hp??max.hp)<=0){notice('Không thể dùng thuốc khi đã tử vong.');return true;}
    if(effects.blocked(ws.entity)){notice('Không thể dùng thuốc khi đang bị khống chế.');return true;}
    if(rule.resource){
      if((r.combat.pvpUntil||0)>now()){notice('Thuốc hồi phục này vô hiệu khi PK.');return true;}
      const current=rule.resource==='mp'?mana(ws):Math.min(max[rule.resource],r.combat[rule.resource]??max[rule.resource]);
      if(current>=max[rule.resource]){notice('Chỉ số này đã đầy.');return true;}
    }
    // Increasing a resource cap does not refill the resource.
    r.combat.hp=Math.min(max.hp,r.combat.hp??max.hp);
    r.combat.mp=mana(ws);
    r.combat.pp=Math.min(max.pp,r.combat.pp??max.pp);
    item.count--;
    effects.apply(ws.entity,{id:item.id,icon:def.icon,name:def.name,desc,duration:rule.duration,status:0,flags:5,itemBuff:true,...(rule.resource?{tickMs:1000,resource:rule.resource,recovery:rule.amount/rule.duration}: {})});
    save();return true;
  }
  return {use};
}
function recover(ws,e,elapsed,{stats,mana,now=Date.now}) {
  if(!e.resource || !ws?.role)return false;
  if(!ws.ready || (ws.readyState!==undefined&&ws.readyState!==1))return true;
  const r=ws.role,max=stats(r),key=e.resource;
  if((r.combat.hp??max.hp)<=0 || (r.combat.pvpUntil||0)>now())return true;
  const exact=(e.remainder||0)+elapsed*e.recovery,n=Math.floor(exact);e.remainder=exact-n;
  const current=key==='mp'?mana(ws):Math.min(max[key],r.combat[key]??max[key]);
  r.combat[key]=Math.min(max[key],current+n);return true;
}
module.exports={rules,active,modify,kyngoBonuses,expMultiplier,create,recover};
