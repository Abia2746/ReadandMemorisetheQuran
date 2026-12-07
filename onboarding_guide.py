"""A public, printable one-page guide; no private learner data or added dependencies."""
import textwrap

STEPS = [
    ("01", "Read & listen", "Open Mushaf. Choose a surah and a short ayah range. Select a reciter, then listen and follow the Arabic."),
    ("02", "Memorise", "Open Memorise. Listen, repeat a small passage, then hide the text and try recalling it from memory."),
    ("03", "Understand & review", "Explore meanings and practise word quizzes. Use Recite to try recording; treat automated feedback as a study aid, not a teacher's verdict."),
    ("04", "My Journey", "Record only what you have memorised. Set your goal, study days and revision time. Adjust or remove a recorded ayah range whenever needed."),
    ("05", "Sanctuary", "Explore your peaceful space and customise it with earned coins. Return to your Qur'an whenever you are ready."),
]
def guide_pdf():
    """Generate a portable PDF with the five first steps, using PDF core fonts."""
    commands=[]
    def rgb(h):
        return " ".join(f"{int(h[i:i+2],16)/255:.4f}" for i in (0,2,4))
    def rect(x,y,w,h,fill):
        commands.append(f"{rgb(fill)} rg {x} {y} {w} {h} re f")
    def text(x,y,value,size=12,font="F1",color="F7F0DD"):
        safe=value.replace(chr(92),chr(92)*2).replace("(",chr(92)+"(").replace(")",chr(92)+")")
        commands.append(f"BT /{font} {size} Tf {rgb(color)} rg 1 0 0 1 {x} {y} Tm ({safe}) Tj ET")
    rect(0,0,595,842,"06231F")
    rect(32,32,531,778,"103B34")
    rect(32,808,531,2,"D4AF6A")
    text(55,777,"A L - M U ' A L L I M",11,"F2","E8C97A")
    text(55,733,"Your Qur'an journey",32,"F3","F7F0DD")
    text(55,698,"begins with one ayah.",32,"F3","F5E0A0")
    text(55,665,"A quick-start guide for your personal learning sanctuary.",11,"F1","D2E8DA")
    rect(55,644,485,1,"D4AF6A")
    y=621
    for num,title,body in STEPS:
        rect(55,y-56,485,72,"17453C")
        rect(67,y-13,30,30,"C9A24B")
        text(73,y-3,num,12,"F2","06231F")
        text(111,y+1,title,16,"F3","F5E0A0")
        for i,line in enumerate(textwrap.wrap(body,75)):
            text(111,y-18-i*13,line,10,"F1","F7F0DD")
        y-=82
    rect(55,126,485,75,"06231F")
    text(68,180,"Your first session",15,"F3","F5E0A0")
    text(68,158,"Choose one short passage. Listen, repeat, recall, then reflect.",11)
    text(68,141,"Go at your own pace. Ask a qualified teacher about Tajweed.",10,"F1","D2E8DA")
    text(55,94,"May Allah grant you understanding, sincerity and steadfastness.",11,"F3","E8C97A")
    text(55,68,"AL-MU'ALLIM   /   GETTING STARTED",9,"F2","D2E8DA")
    stream="\n".join(commands).encode("ascii")
    objects=[b"<< /Type /Catalog /Pages 2 0 R >>",b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>",b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",b"<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>",b"<< /Length "+str(len(stream)).encode()+b" >>\nstream\n"+stream+b"\nendstream"]
    out=bytearray(b"%PDF-1.4\n")
    offsets=[0]
    for i,obj in enumerate(objects,1):
        offsets.append(len(out));out.extend(f"{i} 0 obj\n".encode()+obj+b"\nendobj\n")
    pos=len(out)
    out.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode())
    for offset in offsets[1:]:
        out.extend(f"{offset:010d} 00000 n \n".encode())
    out.extend(f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{pos}\n%%EOF\n".encode())
    return bytes(out)

def render_guide():
    import streamlit as st
    from html import escape
    st.markdown("""
<section style="background:linear-gradient(145deg,#103B34,#06231F);border:1px solid #D4AF6A;border-radius:24px;padding:24px;color:#F7F0DD">
<p style="color:#E8C97A;letter-spacing:3px;font-size:12px">AL-MU'ALLIM / GETTING STARTED</p>
<h1 style="font-family:Georgia;color:#F5E0A0">Your Qur'an journey begins with one ayah.</h1>
<p>Choose one short passage. Listen, repeat, recall and reflect at your own pace.</p>
"""+''.join('<div style="border-top:1px solid #D4AF6A55;padding:14px 0"><b style="color:#E8C97A">'+escape(n+' · '+title)+'</b><p style="margin:5px 0;line-height:1.6">'+escape(body)+'</p></div>' for n,title,body in STEPS)+"""
<p style="color:#E8C97A">May Allah grant you understanding, sincerity and steadfastness.</p></section>
""",unsafe_allow_html=True)
    st.download_button("Download your quick-start guide (PDF)",data=guide_pdf(),file_name="Al-Muallim-Quick-Start.pdf",mime="application/pdf",use_container_width=True)
    if st.button("Return home",key="am_guide_home",use_container_width=True):
        st.query_params["area"]="home"
        st.rerun()
