// Authenticated one-time welcome email. No caller-supplied recipient or content.
const HTML = "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Your Qur’an journey begins here</title></head>\n<body style=\"margin:0;padding:0;background:#06231F;font-family:Arial,sans-serif;color:#F5EAD0\">\n<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" style=\"background:#06231F\"><tr><td align=\"center\" style=\"padding:28px 12px\">\n<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" style=\"max-width:560px;background:#103B34;border:1px solid #D4AF6A;border-radius:24px\">\n<tr><td align=\"center\" style=\"padding:32px 22px 14px\"><div style=\"font-size:38px;color:#E8C97A\">✧</div><div style=\"font-size:11px;letter-spacing:3px;color:#E8C97A\">AL-MU’ALLIM</div><p dir=\"rtl\" lang=\"ar\" style=\"font-family:Georgia,serif;font-size:23px;color:#F5E0A0;line-height:1.8\">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</p><h1 style=\"font-family:Georgia,serif;font-weight:normal;font-size:31px;color:#F5E0A0;line-height:1.2;margin:16px 0\">A beautiful beginning</h1></td></tr>\n<tr><td style=\"padding:0 28px 20px;font-size:15px;line-height:1.8;color:#F5EAD0;text-align:center\"><p>Assalamu alaikum wa rahmatullahi wa barakatuh.</p><p>May Allah bless your journey with the Qur’an, make its words easy to remember, and grant you understanding, sincerity and steadfastness.</p><p style=\"color:#F5E0A0;font-family:Georgia,serif;font-size:19px\">One ayah. One sincere intention. A beautiful beginning.</p></td></tr>\n<tr><td align=\"center\" style=\"padding:4px 20px 20px\"><a href=\"https://readandmemorisethequran-9uvtv8lpn9ozytdqtk6ceh.streamlit.app/\" style=\"display:inline-block;background:#E8C97A;background-image:linear-gradient(180deg,#F5E0A0,#C9A227);border:1px solid #F5E0A0;border-radius:30px;padding:17px 30px;color:#06231F;font-size:16px;text-decoration:none;font-weight:bold\">Continue my Qur’an journey</a><p style=\"font-size:12px;color:#D2E8DA\">Your account is ready. Begin whenever you feel prepared.</p></td></tr>\n<tr><td style=\"padding:18px 28px;border-top:1px solid #D4AF6A;font-size:13px;line-height:1.8;color:#D2E8DA\"><h2 style=\"font-family:Georgia,serif;color:#F5E0A0;font-size:21px;margin:0 0 12px\">Your first steps</h2><p><strong style=\"color:#F5EAD0\">Read &amp; listen:</strong> Choose a surah and reciter.<br><strong style=\"color:#F5EAD0\">Memorise:</strong> Repeat, recall and practise.<br><strong style=\"color:#F5EAD0\">Understand &amp; review:</strong> Explore meanings and revise.<br><strong style=\"color:#F5EAD0\">My Journey:</strong> Follow your personal Hifdh plan.<br><strong style=\"color:#F5EAD0\">Sanctuary:</strong> Personalise your quiet space.</p></td></tr>\n<tr><td align=\"center\" style=\"padding:6px 24px 24px\"><a href=\"https://readandmemorisethequran-9uvtv8lpn9ozytdqtk6ceh.streamlit.app/?area=guide\" style=\"display:inline-block;border:1px solid #D4AF6A;border-radius:20px;padding:13px 22px;color:#F5E0A0;text-decoration:none;font-weight:bold;font-size:14px\">Open your quick-start guide</a><p style=\"font-size:12px;color:#D2E8DA;margin:9px 0\">Five simple steps · Includes a printable PDF</p></td></tr>\n<tr><td align=\"center\" style=\"padding:18px 25px 28px;font-size:11px;line-height:1.7;color:#B9D2C7\">You received this one-time welcome because you created an Al-Mu’allim account. No marketing subscription has been added.<br><br>Al-Mu’allim · Your Qur’an companion</td></tr></table></td></tr></table></body></html>";
const json = (status: number, outcome: string) => new Response(JSON.stringify({ outcome }), {status, headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
Deno.serve(async (req: Request) => {
  if(req.method !== "POST") return json(405,"method_not_allowed");
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = req.headers.get("Authorization");
  if(!authorization?.startsWith("Bearer ")) return json(401,"not_authenticated");
  if(!url || !anon || !service) return json(503,"service_unavailable");
  try {
    const verified = await fetch(url+"/auth/v1/user",{headers:{apikey:anon,Authorization:authorization},signal:AbortSignal.timeout(8000)});
    if(!verified.ok) return json(401,"not_authenticated");
    const user = await verified.json();
    if(!user.email_confirmed_at || typeof user.email!=="string" || !/^[0-9a-f-]{36}$/i.test(user.id)) return json(403,"unverified_account");
    const age = Date.now()-Date.parse(user.created_at);
    if(!Number.isFinite(age) || age < -300000 || age > 30*86400000) return json(200,"not_new");
    const apiKey = Deno.env.get("BREVO_API_KEY");
    const sender = Deno.env.get("WELCOME_SENDER_EMAIL") || "almuallimquransupport@gmail.com";
    if(!apiKey) return json(503,"mail_not_configured");
    const endpoint = url+"/rest/v1/welcome_email_receipts";
    const db = {apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"};
    const row = "?user_id=eq."+encodeURIComponent(user.id);
    // Atomic unique-key claim. A concurrent request cannot send another welcome.
    const claim = await fetch(endpoint+"?on_conflict=user_id",{method:"POST",headers:{...db,Prefer:"resolution=ignore-duplicates,return=representation"},body:JSON.stringify({user_id:user.id,status:"claimed"}),signal:AbortSignal.timeout(8000)});
    if(!claim.ok) return json(503,"receipt_unavailable");
    const claimed = await claim.json();
    if(!Array.isArray(claimed)) return json(503,"receipt_unavailable");
    if(!claimed.length) {
      // Retry only after explicit mail rejection and at least one hour.
      const cutoff = encodeURIComponent(new Date(Date.now()-3600000).toISOString());
      const retry = await fetch(endpoint+row+"&status=eq.failed&attempted_at=lt."+cutoff,{method:"PATCH",headers:{...db,Prefer:"return=representation"},body:JSON.stringify({status:"claimed",attempted_at:new Date().toISOString()}),signal:AbortSignal.timeout(8000)});
      if(!retry.ok) return json(503,"receipt_unavailable");
      const rows = await retry.json();
      if(!Array.isArray(rows)||!rows.length) return json(200,"already_claimed");
    }
    const setStatus = async (status:string) => {
      const r=await fetch(endpoint+row+"&status=eq.claimed",{method:"PATCH",headers:db,body:JSON.stringify({status}),signal:AbortSignal.timeout(8000)});
      return r.ok;
    };
    // A timeout/ambiguous response keeps the claim, avoiding duplicate delivery.
    let response: Response;
    try {
      response=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":apiKey,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({sender:{name:"Al-Mu’allim",email:sender},to:[{email:user.email}],subject:"A beautiful beginning · Welcome to Al-Mu’allim",htmlContent:HTML,headers:{IdempotencyKey:user.id}}),signal:AbortSignal.timeout(10000)});
    } catch {return json(503,"delivery_uncertain");}
    if(response.ok) {
      await setStatus("accepted");
      return json(200,"accepted");
    }
    if(response.status>=400 && response.status<500 && response.status!==408 && response.status!==409) {
      await setStatus("failed");
      return json(503,"mail_rejected");
    }
    return json(503,"delivery_uncertain");
  } catch {return json(503,"service_unavailable");}
});
