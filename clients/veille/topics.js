// Whole terms, folded accents and punctuation. Multiple topics may match.
const normalize=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
	.replaceAll('œ','oe').replace(/[^a-z0-9]+/g,' ').trim();
const rules=await fetch('./topics.json').then(r=>r.json());
export const topics=rules.map(([fr,en,words])=>({fr,en,words:words.split('|').map(normalize)}));
export function classify(item) {
	const text=' '+normalize([item.title,item.summary].join(' '))+' ';
	return topics.flatMap((rule,index)=>{
		const match=rule.words.find(w=>text.includes(' '+w+' ') || (w.length>4 && text.includes(' '+w+'s ')));
		return match?[{index,match}]:[];
	});
}

const builtIn=topics.length;
export function customRules(rules=[]) {
	topics.splice(builtIn);
	for(const rule of rules) {
		const words=rule.words.split('|').map(normalize).filter(Boolean);
		topics.push({fr:rule.name,en:rule.name,words});
	}
}
