export default {
	async scheduled(controller,env,ctx) {
		ctx.waitUntil(runBot(env));
	},
	async fetch() {
		return new Response("Calendar Bot is running.");
	}
};

function auth(env) {
	return "Basic "+btoa(`${env.ICLOUD_EMAIL}:${env.ICLOUD_APP_PASSWORD}`);
}

function decodeXml(value) {
	return value.replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'");
}

function prop(xml,name) {
	const match=xml.match(new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)<\\/(?:\\w+:)?${name}\\s*>`,"i"));
	return match?.[1]??"";
}

function href(xml) {
	return decodeXml(prop(xml,"href").trim());
}

function unfoldICS(text) {
	return text.replace(/\r?\n[ \t]/g,"");
}

function unescapeICS(value) {
	return value.replace(/\\n/gi,"\n").replace(/\\,/g,",").replace(/\\;/g,";").replace(/\\\\/g,"\\");
}

function getICSLine(lines,name) {
	return lines.find(line=>new RegExp(`^${name}(?:;[^:]*)?:`,"i").test(line))??"";
}

function getICSValue(lines,name) {
	const line=getICSLine(lines,name);
	const colon=line.indexOf(":");
	return colon<0?"":line.slice(colon+1).trim();
}

function getICSParam(lines,name,param) {
	const line=getICSLine(lines,name);
	const match=line.match(new RegExp(`(?:^|;)${param}=([^;:]+)`,"i"));
	return match?.[1]??"";
}

function dateParts(value) {
	const match=value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
	if(!match)return null;
	return {
		year:+match[1],month:+match[2],day:+match[3],
		hour:+match[4],minute:+match[5],second:+(match[6]??0),
		utc:!!match[7]
	};
}

function zonedDate(parts,tzid) {
	const target=Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute,parts.second);
	if(!tzid)return new Date(target);
	let guess=target;
	for(let i=0;i<3;i++) {
		const values=new Intl.DateTimeFormat("en-CA",{
			timeZone:tzid,year:"numeric",month:"2-digit",day:"2-digit",
			hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"
		}).formatToParts(new Date(guess));
		const get=type=>+values.find(p=>p.type===type).value;
		const shown=Date.UTC(get("year"),get("month")-1,get("day"),get("hour"),get("minute"),get("second"));
		guess+=target-shown;
	}
	return new Date(guess);
}

function parseICSDate(value,tzid="") {
	if(!value)return null;
	if(/^\d{8}$/.test(value)) {
		return {date:new Date(Date.UTC(+value.slice(0,4),+value.slice(4,6)-1,+value.slice(6,8))),allDay:true};
	}
	const parts=dateParts(value);
	if(!parts)return null;
	return {date:parts.utc?new Date(Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute,parts.second)):zonedDate(parts,tzid),allDay:false};
}

function formatDate(value,tzid="") {
	const parsed=parseICSDate(value,tzid);
	if(!parsed)return value||"日時未設定";
	if(parsed.allDay) {
		return `${parsed.date.getUTCFullYear()}/${String(parsed.date.getUTCMonth()+1).padStart(2,"0")}/${String(parsed.date.getUTCDate()).padStart(2,"0")}（終日）`;
	}
	return new Intl.DateTimeFormat("ja-JP",{
		timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit",
		hour:"2-digit",minute:"2-digit",hourCycle:"h23"
	}).format(parsed.date);
}

function tokyoParts(date) {
	const parts=new Intl.DateTimeFormat("en-CA",{
		timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit",
		hour:"2-digit",minute:"2-digit",hourCycle:"h23"
	}).formatToParts(date);
	return Object.fromEntries(parts.filter(p=>p.type!=="literal").map(p=>[p.type,+p.value]));
}

function tokyoDayKey(date) {
	const p=tokyoParts(date);
	return `${p.year}-${String(p.month).padStart(2,"0")}-${String(p.day).padStart(2,"0")}`;
}

async function dav(url,env,body,depth="0") {
	const response=await fetch(url,{
		method:"PROPFIND",
		headers:{
			"Authorization":auth(env),
			"Depth":depth,
			"Content-Type":"application/xml; charset=utf-8"
		},
		body
	});
	if(response.status!==207)throw new Error(`PROPFIND HTTP ${response.status}`);
	return response.text();
}

async function fetchUpcomingEvents(env) {
	const principalXml=await dav(
		"https://caldav.icloud.com/",env,
		`<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>`
	);
	const principalUrl=new URL(href(prop(principalXml,"current-user-principal")),"https://caldav.icloud.com/").href;
	const homeXml=await dav(
		principalUrl,env,
		`<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-home-set/></d:prop></d:propfind>`
	);
	const homeUrl=new URL(href(prop(homeXml,"calendar-home-set")),principalUrl).href;
	const listing=await dav(
		homeUrl,env,
		`<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:resourcetype/></d:prop></d:propfind>`,"1"
	);
	const calendars=[...listing.matchAll(/<(?:\w+:)?response\b[^>]*>([\s\S]*?)<\/(?:\w+:)?response\s*>/gi)]
		.filter(m=>/<(?:\w+:)?calendar(?:\s|\/?>)/i.test(prop(m[1],"resourcetype")))
		.map(m=>new URL(href(m[1]),homeUrl).href);

	const now=new Date();
	const start=new Date(now.getTime()-86400000).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
	const end=new Date(now.getTime()+31*86400000).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
	const events=[];

	for(const calendarUrl of calendars) {
		const response=await fetch(calendarUrl,{
			method:"REPORT",
			headers:{
				"Authorization":auth(env),"Depth":"1",
				"Content-Type":"application/xml; charset=utf-8"
			},
			body:`<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
	<d:prop><d:getetag/><c:calendar-data/></d:prop>
	<c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${start}" end="${end}"/></c:comp-filter></c:comp-filter></c:filter>
</c:calendar-query>`
		});
		if(response.status!==207)throw new Error(`REPORT HTTP ${response.status}`);
		const xml=await response.text();

		for(const match of xml.matchAll(/<(?:\w+:)?response\b[^>]*>([\s\S]*?)<\/(?:\w+:)?response\s*>/gi)) {
			const ics=unfoldICS(decodeXml(prop(match[1],"calendar-data")));
			if(!ics)continue;
			for(const block of ics.matchAll(/BEGIN:VEVENT([\s\S]*?)END:VEVENT/g)) {
				const lines=block[1].split(/\r?\n/);
				const uid=getICSValue(lines,"UID");
				const title=unescapeICS(getICSValue(lines,"SUMMARY"))||"(タイトルなし)";
				const startValue=getICSValue(lines,"DTSTART");
				const endValue=getICSValue(lines,"DTEND");
				const tzid=getICSParam(lines,"DTSTART","TZID");
				const startDate=parseICSDate(startValue,tzid);
				const location=unescapeICS(getICSValue(lines,"LOCATION"));
				if(!uid||!startDate)continue;
				events.push({
					key:`${calendarUrl}|${uid}|${getICSValue(lines,"RECURRENCE-ID")}`,
					title,start:startDate.date.toISOString(),
					startText:formatDate(startValue,tzid),
					endText:formatDate(endValue,getICSParam(lines,"DTEND","TZID")),
					location,allDay:startDate.allDay
				});
			}
		}
	}
	return events;
}

async function sendDiscord(env,content) {
	const response=await fetch(env.DISCORD_WEBHOOK_URL,{
		method:"POST",
		headers:{"Content-Type":"application/json"},
		body:JSON.stringify({content})
	});
	if(!response.ok)throw new Error(`Discord送信失敗: HTTP ${response.status}`);
}

async function runBot(env) {
	if(!env.ICLOUD_EMAIL||!env.ICLOUD_APP_PASSWORD||!env.DISCORD_WEBHOOK_URL||!env.CALENDAR_STATE) {
		throw new Error("必要なSecretまたはKVバインディングがありません");
	}

	const events=await fetchUpcomingEvents(env);
	const baselineKey="calendar-baseline-v1";
	const stateKey="calendar-notified-v2";
	const baseline=await env.CALENDAR_STATE.get(baselineKey);
	const stored=await env.CALENDAR_STATE.get(stateKey);
	const state=stored?JSON.parse(stored):{events:[],reminders:[]};
	const notifiedEvents=new Set(state.events??[]);
	const notifiedReminders=new Set(state.reminders??[]);

	if(baseline===null) {
		for(const event of events)notifiedEvents.add(event.key);
		await env.CALENDAR_STATE.put(stateKey,JSON.stringify({
			events:[...notifiedEvents],reminders:[...notifiedReminders]
		}));
		await env.CALENDAR_STATE.put(baselineKey,"initialized");
		console.log(`初回登録完了: ${events.length}件。通知は送信していません。`);
		return;
	}

	const now=new Date();
	const currentKeys=new Set(events.map(event=>event.key));

	for(const event of events) {
		if(!notifiedEvents.has(event.key)) {
			await sendDiscord(env,[
				"📅 新しい予定が見つかったよ！",
				`**${event.title}**`,
				`開始：${event.startText}`,
				event.endText?`終了：${event.endText}`:"",
				event.location?`場所：${event.location}`:""
			].filter(Boolean).join("\n"));
			notifiedEvents.add(event.key);
		}

		if(event.allDay)continue;
		const startTime=new Date(event.start).getTime();
		const minutes=(startTime-now.getTime())/60000;

		for(const target of [60,30]) {
			const reminderKey=`${event.key}|${target}`;
			if(minutes<=target&&minutes>target-5&&!notifiedReminders.has(reminderKey)) {
				await sendDiscord(env,[
					`⏰ **予定の${target}分前だよ！**`,
					`**${event.title}**`,
					`開始：${event.startText}`,
					event.location?`場所：${event.location}`:""
				].filter(Boolean).join("\n"));
				notifiedReminders.add(reminderKey);
			}
		}
	}

	// 日本時間20時に翌日の予定一覧を送信
	const parts=tokyoParts(now);
	const tomorrowKey=tokyoDayKey(new Date(now.getTime()+86400000));
	if(parts.hour===20&&parts.minute<5) {
		const dailyKey=`daily-summary-${tomorrowKey}`;
		if(await env.CALENDAR_STATE.get(dailyKey)===null) {
			const tomorrows=events.filter(event=>tokyoDayKey(new Date(event.start))===tomorrowKey)
				.sort((a,b)=>new Date(a.start)-new Date(b.start));
			const message=tomorrows.length
				?`🌙 **明日の予定（${tomorrowKey}）**\n\n`+tomorrows.map(event=>
					`• **${event.title}**${event.allDay?"（終日）":`\n  開始：${event.startText}`}${event.location?`\n  場所：${event.location}`:""}`
				).join("\n\n")
				:`🌙 **明日の予定（${tomorrowKey}）**\n明日は登録されている予定がないよ。`;
			await sendDiscord(env,message);
			await env.CALENDAR_STATE.put(dailyKey,"sent");
			console.log(`明日の予定一覧を送信: ${tomorrowKey}`);
		}
	}

	for(const key of notifiedEvents) {
		if(!currentKeys.has(key))notifiedEvents.delete(key);
	}
	await env.CALENDAR_STATE.put(stateKey,JSON.stringify({
		events:[...notifiedEvents],reminders:[...notifiedReminders]
	}));
	console.log(`確認完了: ${events.length}件`);
}