import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "maillead-payments-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({ stdin: { contents: `
export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
export { applyMigrations } from "./server/runtime/migrate.ts";
export * from "./src/lib/booking/payments/service.ts";
export * from "./src/lib/booking/payments/stripe.ts";
export * from "./src/lib/booking/payments/utils.ts";
export * from "./src/lib/booking/payments/validate.ts";
export { createBookedCalendarEvents } from "./src/lib/booking/create.ts";
export { recordBooking } from "./src/lib/booking/bookings.ts";
export { getDb } from "./src/db/index.ts";
export { exportDatabaseRecords, restoreDatabaseRecords } from "./src/lib/backups/export.ts";
export { POST as postStripeWebhook } from "./src/app/api/public/payments/stripe/route.ts";
export * as stripeAdmin from "./src/app/api/booking/payments/stripe/route.ts";
export { setTestEnv } from "@/lib/cloudflare";
export { reconcilePaidContact } from "./src/lib/booking/payments/marketing.ts";
export { recordBookingContact, saveBookingMarketing } from "./src/lib/booking/marketing.ts";
export { confirmSubscription } from "./src/lib/marketing/capture.ts";
`, resolveDir: root, sourcefile: "booking-payments-entry.ts" }, outfile: join(directory, "entry.mjs"), bundle: true, platform: "node", format: "esm", target: "node24", tsconfig: join(root, "tsconfig.json"), packages: "external", logLevel: "silent", plugins: [{ name:"payment-runtime-fixture", setup(builder) {
	builder.onResolve({filter:/^(@\/lib\/cloudflare|@\/lib\/auth\/cookies|next\/server)$/}, (args)=>({path:args.path,namespace:"payment-fixture"}));
	builder.onLoad({filter:/.*/,namespace:"payment-fixture"}, ({path})=>({contents:path==="@/lib/cloudflare" ? "let env; export function setTestEnv(value){env=value;} export function getEnv(){return env;}" : path==="@/lib/auth/cookies" ? "export async function getCurrentUser(env){return env.testUser??null;}" : "export const NextResponse={json:(value,init)=>Response.json(value,init),redirect:(url)=>Response.redirect(url)};",loader:"js"}));
} }] });
const lib = await import(pathToFileURL(join(directory, "entry.mjs")).href);
const price = { provider: "stripe", amount: 12345, currency: "brl" };
const secret = ["sk", "test", crypto.randomUUID().replaceAll("-", "")].join("_");
// Generated for this run only: never a real Stripe credential or a static secret-shaped fixture.
const signingSecret = ["whsec", crypto.randomUUID().replaceAll("-", "")].join("_");
const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const at = (time) => `${day}T${time}:00.000Z`;
const event = { id: "event-1", userId: "host", hostIds: ["host"], name: "Intro", durationMinutes: 60, location: "", color: "#2563eb", timeZone: "UTC", weekdays: [0,1,2,3,4,5,6], timeRanges: [{ startTime: "09:00", endTime: "17:00" }] };

function network({ lose = false, reject = false } = {}) {
	const calls = [];
	return { calls, fetch: async (url, init) => {
		calls.push({ url, ...init });
		if (url.endsWith("/balance")) return Response.json({ object: "balance" });
		if (lose) throw new Error("timeout after accepted");
		if (reject) return Response.json({ error: "bad" }, { status: 400 });
		return Response.json({ id: "cs_test_123", url: "https://checkout.stripe.com/c/pay/cs_test_123" });
	} };
}

async function fixture(t) {
	const database = new lib.SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await lib.applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec("INSERT INTO users (id,email,password_hash,name,created_at) VALUES ('host','host@example.com','hash','Host',1)");
	const env = { DB: database, CONFIG_ENCRYPTION_KEY: "test-key" };
	assert.equal(await lib.saveStripeConfig(env, "host", secret, signingSecret, network()), true);
	return { env, database };
}

async function reserve(env, approval = false) {
	const ids = [];
	assert.equal(await lib.createBookedCalendarEvents(env, event, "Ana", "ana@example.com", at("12:00"), at("13:00"), [], "", ids), true);
	const row = await lib.recordBooking(env, { event, guestName: "Ana", guestEmail: "ana@example.com", guestEmails: [], phone: "", details: "", startsAt: at("12:00"), endsAt: at("13:00"), calendarIds: ids, locale: "pt-BR", pending: approval, awaitingPayment: true });
	return { ...row, ids };
}
const paidSession = (id, more = {}) => ({ id: "cs_test_123", client_reference_id: id, metadata: { booking_id: id }, amount_total: 12345, currency: "brl", payment_status: "paid", status: "complete", livemode: false, ...more });

test("prices are integer minor units and invalid paid settings never silently turn free", async (t) => {
	assert.deepEqual(lib.readBookingPrice(price), price);
	for (const value of [{...price, amount:1.1}, {...price, amount:0}, {...price, currency:"jpy"}, {...price, provider:"unknown"}]) assert.equal(lib.readBookingPrice(value), null);
	const { env } = await fixture(t);
	assert.ok(await lib.paymentOptionsError(env, { isPrimaryAdmin:false }, {options:{payment:price}}));
	assert.ok(await lib.paymentOptionsError(env, { isPrimaryAdmin:true }, {options:{payment:{...price,amount:0}}}));
	assert.equal(await lib.paymentOptionsError(env, { isPrimaryAdmin:true }, {options:{payment:price}}), null);
	await lib.removeStripeConfig(env);
	assert.ok(await lib.paymentOptionsError(env, { isPrimaryAdmin:true }, {options:{payment:price}}));
});

test("raw-body Stripe signatures reject tampering, stale times and conflicting timestamps", async () => {
	const now = Date.now();
	const raw = JSON.stringify({ id:"evt_1", type:"checkout.session.completed" });
	const timestamp = String(Math.floor(now/1000));
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey("raw", encoder.encode(signingSecret), { name:"HMAC",hash:"SHA-256" },false,["sign"]);
	const signature = [...new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode(`${timestamp}.${raw}`)))].map(n=>n.toString(16).padStart(2,"0")).join("");
	const header = `t=${timestamp},v1=${signature}`;
	assert.equal(await lib.verifyStripeSignature(raw,header,signingSecret,now),true);
	assert.equal(await lib.verifyStripeSignature(`${raw} `,header,signingSecret,now),false);
	assert.equal(await lib.verifyStripeSignature(raw,header,signingSecret,now+301000),false);
	assert.equal(await lib.verifyStripeSignature(raw,`${header},t=${timestamp}`,signingSecret,now),false);
	assert.equal(await lib.verifyStripeSignature(raw,header,"wrong",now),false);
});

test("a Checkout holds the slot, seals credentials, takes server-side price and uses idempotency", async (t) => {
	const { env, database } = await fixture(t);
	const row = await reserve(env);
	const net = network();
	const now = Date.now();
	assert.match(await lib.startBookingPayment(env,row.id,row.token,price,"https://mail.example.com",false,net,now),/^https:\/\/checkout\.stripe\.com\//);
	const request = net.calls[0];
	const body = new URLSearchParams(request.body);
	assert.equal(body.get("line_items[0][price_data][unit_amount]"),"12345");
	assert.equal(body.get("client_reference_id"),row.id);
	assert.equal(body.get("payment_method_types[0]"),"card");
	assert.equal(request.headers["Idempotency-Key"],`booking:${row.id}`);
	assert.ok(Number(body.get("expires_at"))*1000 >= now + 30*60000);
	assert.equal(database.db.prepare("SELECT status FROM bookings WHERE id=?").get(row.id).status,"awaiting_payment");
	assert.equal(await lib.createBookedCalendarEvents(env,event,"Other","other@example.com",at("12:00"),at("13:00")),false);
	const stored = JSON.stringify(database.db.prepare("SELECT * FROM booking_payments").all()) + JSON.stringify(database.db.prepare("SELECT * FROM booking_rules").all());
	for (const value of [secret,signingSecret,row.token]) assert.ok(!stored.includes(value));
	assert.equal(await lib.claimPaidBooking(env,row.id),null,"no payment, no confirmation");
});

test("verified payment matches session, amount, currency and mode; duplicate fulfillment claims once", async (t) => {
	const { env, database } = await fixture(t);
	const row = await reserve(env);
	await lib.startBookingPayment(env,row.id,row.token,price,"https://mail.example.com",false,network());
	for (const more of [{amount_total:1},{currency:"usd"},{id:"cs_other"},{livemode:true},{payment_status:"unpaid"},{metadata:{booking_id:"other"}}]) assert.equal(await lib.acceptStripePayment(env,paidSession(row.id,more),false),null);
	assert.deepEqual(await lib.acceptStripePayment(env,paidSession(row.id),false),{bookingId:row.id,late:false});
	assert.deepEqual(await lib.acceptStripePayment(env,paidSession(row.id),false),{bookingId:row.id,late:false});
	const claims = await Promise.all([lib.claimPaidBooking(env,row.id),lib.claimPaidBooking(env,row.id)]);
	assert.equal(claims.filter(Boolean).length,1);
	assert.equal(database.db.prepare("SELECT status FROM bookings WHERE id=?").get(row.id).status,"confirmed");
	assert.equal(await lib.expireBookingPayments(env,new Date(Date.now()+40*60000)),0);
	assert.equal(database.db.prepare("SELECT COUNT(*) n FROM calendar_events").get().n,1);
});

test("payment can require approval; expiry frees slots and late payments never reclaim them", async (t) => {
	const { env, database } = await fixture(t);
	const row = await reserve(env,true);
	const now = Date.now();
	await lib.startBookingPayment(env,row.id,row.token,price,"https://mail.example.com",true,network(),now);
	assert.equal(await lib.expireBookingPayments(env,new Date(now+32*60000)),1);
	assert.equal(database.db.prepare("SELECT COUNT(*) n FROM calendar_events").get().n,0);
	assert.equal(database.db.prepare("SELECT status FROM bookings WHERE id=?").get(row.id).status,"canceled");
	assert.deepEqual(await lib.acceptStripePayment(env,paidSession(row.id),false,new Date(now+33*60000)),{bookingId:row.id,late:true});
	assert.equal(await lib.claimPaidBooking(env,row.id),null);
	assert.equal(await lib.expireBookingPayments(env,new Date(now+34*60000)),0);
});

test("an approved payment on an approval type still waits for the host", async (t) => {
	const { env, database } = await fixture(t);
	const row = await reserve(env,true);
	await lib.startBookingPayment(env,row.id,row.token,price,"https://mail.example.com",true,network());
	await lib.acceptStripePayment(env,paidSession(row.id),false);
	await lib.claimPaidBooking(env,row.id);
	assert.equal(database.db.prepare("SELECT status FROM bookings WHERE id=?").get(row.id).status,"pending");
});

test("lost Checkout responses expire safely, definite rejection releases, and orphan holds cannot stay forever", async (t) => {
	const { env, database } = await fixture(t);
	const row = await reserve(env);
	const now = Date.now();
	await assert.rejects(lib.startBookingPayment(env,row.id,row.token,price,"https://mail.example.com",false,network({lose:true}),now));
	assert.equal(database.db.prepare("SELECT status FROM bookings WHERE id=?").get(row.id).status,"awaiting_payment");
	await lib.expireBookingPayments(env,new Date(now+32*60000));
	const next = await reserve(env);
	await assert.rejects(lib.startBookingPayment(env,next.id,next.token,price,"https://mail.example.com",false,network({reject:true})));
	assert.equal(database.db.prepare("SELECT status FROM bookings WHERE id=?").get(next.id).status,"canceled");
	const orphan = await reserve(env);
	await lib.expireBookingPayments(env,new Date(Date.now()+32*60000));
	assert.equal(database.db.prepare("SELECT status FROM bookings WHERE id=?").get(orphan.id).status,"canceled");
});

test("payment records round-trip with bookings; old backups and a database before migration still work", async (t) => {
	const { env, database } = await fixture(t);
	const row = await reserve(env);
	await lib.startBookingPayment(env,row.id,row.token,price,"https://mail.example.com",false,network());
	const bytes = await lib.exportDatabaseRecords(env.DB);
	const document = JSON.parse(new TextDecoder().decode(bytes));
	assert.equal(document.tables.booking_payments.length,1);
	const buffer = (data) => data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
	await lib.restoreDatabaseRecords(env.DB,buffer(bytes));
	assert.equal(database.db.prepare("SELECT amount FROM booking_payments").get().amount,12345);
	delete document.tables.booking_payments;
	document.includedTables = document.includedTables.filter((table)=>table!=="booking_payments");
	await lib.restoreDatabaseRecords(env.DB,buffer(new TextEncoder().encode(JSON.stringify(document))));
	assert.equal(database.db.prepare("SELECT COUNT(*) n FROM booking_payments").get().n,0);
	database.db.exec("DROP TABLE booking_payments");
	const old = JSON.parse(new TextDecoder().decode(await lib.exportDatabaseRecords(env.DB)));
	assert.deepEqual(old.tables.booking_payments,[]);
	await lib.restoreDatabaseRecords(env.DB,buffer(new TextEncoder().encode(JSON.stringify(old))));
});

test("webhook HTTP entry point authenticates raw bytes and processes duplicate notifications without duplicate mail", async (t) => {
	const { env, database } = await fixture(t);
	lib.setTestEnv(env);
	const row = await reserve(env);
	await lib.startBookingPayment(env,row.id,row.token,price,"https://mail.example.com",false,network());
	const body = JSON.stringify({ id:"evt_checkout_1",type:"checkout.session.completed",created:Math.floor(Date.now()/1000),livemode:false,data:{object:paidSession(row.id)} });
	const encoder=new TextEncoder();
	const timestamp=String(Math.floor(Date.now()/1000));
	const key=await crypto.subtle.importKey("raw",encoder.encode(signingSecret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
	const signature=[...new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode(`${timestamp}.${body}`)))].map(n=>n.toString(16).padStart(2,"0")).join("");
	const request=(raw,header)=>new Request("https://mail.example.com/api/public/payments/stripe",{method:"POST",headers:{"stripe-signature":header},body:raw});
	assert.equal((await lib.postStripeWebhook(request(body,"bad"))).status,400);
	assert.equal((await lib.postStripeWebhook(request(`${body} `,`t=${timestamp},v1=${signature}`))).status,400);
	assert.equal(database.db.prepare("SELECT status FROM bookings WHERE id=?").get(row.id).status,"awaiting_payment");
	const warnings=t.mock.method(console,"warn",()=>{});
	assert.equal((await lib.postStripeWebhook(request(body,`t=${timestamp},v1=${signature}`))).status,200);
	assert.equal((await lib.postStripeWebhook(request(body,`t=${timestamp},v1=${signature}`))).status,200);
	assert.equal(database.db.prepare("SELECT status FROM bookings WHERE id=?").get(row.id).status,"confirmed");
	assert.equal(database.db.prepare("SELECT status FROM booking_messages WHERE key=?").get(`${row.id}|payment`).status,"failed","missing mailbox is recorded rather than reported sent");
	assert.equal(warnings.mock.callCount(),1,"duplicate webhook does not resend the confirmation");
});

test("Stripe configuration requires a primary session and same-origin mutation and never returns credentials", async(t)=>{
	const {env}=await fixture(t); lib.setTestEnv(env);
	const request=(method,origin="https://mail.example.com")=>new Request("https://mail.example.com/api/booking/payments/stripe",{method,headers:{Origin:origin,"Content-Type":"application/json"},...(method==="PUT"?{body:JSON.stringify({secretKey:secret,webhookSecret:signingSecret})}:{})});
	assert.equal((await lib.stripeAdmin.GET(request("GET"))).status,401);
	env.testUser={id:"host",isPrimaryAdmin:false,calendarEnabled:true};
	assert.equal((await lib.stripeAdmin.GET(request("GET"))).status,403);
	env.testUser.isPrimaryAdmin=true;
	assert.equal((await lib.stripeAdmin.PUT(request("PUT","https://attacker.example.com"))).status,403);
	const view=await (await lib.stripeAdmin.GET(request("GET"))).json();
	assert.equal(view.configured,true);
	assert.ok(!JSON.stringify(view).includes(secret)&&!JSON.stringify(view).includes(signingSecret));
});

test("a payment before double opt-in gets the paid tag only after consent, without recreating contacts or renewing it", async(t)=>{
	const {env,database}=await fixture(t);
	database.db.exec("UPDATE users SET is_primary_admin=1 WHERE id='host'");
	const marketing=new lib.SqliteDatabase(":memory:");t.after(()=>marketing.db.close());
	for(const file of readdirSync(join(root,"drizzle-marketing")).sort()) marketing.db.exec(readFileSync(join(root,"drizzle-marketing",file),"utf8"));
	env.MARKETING_DB=marketing;
	await lib.saveBookingMarketing(marketing,"event-1",{listId:"",newList:"",tags:[],consentText:"",doubleOptIn:true});
	let consentToken="";
	await lib.recordBookingContact(marketing,{eventId:"event-1",eventName:"Intro",name:"Ana",email:"ana@example.com",noticeText:"Aceito receber",awaitingPayment:true,sendConfirmation:async(_to,token)=>{consentToken=token;}});
	const row=await reserve(env);
	await lib.startBookingPayment(env,row.id,row.token,price,"https://mail.example.com",false,network());
	await lib.acceptStripePayment(env,paidSession(row.id),false);
	await lib.reconcilePaidContact(env,"ana@example.com","event-1");
	assert.equal(marketing.db.prepare("SELECT COUNT(*) n FROM marketing_contacts").get().n,0);
	assert.equal(await lib.confirmSubscription(marketing,consentToken),true);
	await lib.reconcilePaidContact(env,"ana@example.com","event-1",1000);
	assert.deepEqual(marketing.db.prepare("SELECT tag FROM marketing_contact_tags ORDER BY tag").all().map(r=>r.tag),["agendou-pago"]);
	await lib.reconcilePaidContact(env,"ana@example.com","event-1",2000);
	assert.equal(marketing.db.prepare("SELECT created_at FROM marketing_contact_tags WHERE tag='agendou-pago'").get().created_at,1000);
});
