(()=>{"use strict";
// Screen-only tools. Search rendered content locally and leave all business filters intact.
function mountPageTools856(host) {
    const bar = document.createElement("div");
    bar.className = "ops-tools";
    bar.innerHTML = '<label class="ops-find"><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><input type="search" aria-label="Cari data halaman" placeholder="Cari data halaman..." title="Enter untuk mencari, Shift + Enter untuk kembali" autocomplete="off"><output aria-live="polite"></output></label><span class="ops-date"><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M7 2v6m10-6v6M7 14h2m2 0h2m2 0h2M7 17h2m2 0h2"/></svg><time></time></span>';
    host.insertBefore(bar, host.querySelector(":scope > .bbm-topnav-right,:scope > .topbar-actions,:scope > .account-menu") || null);
    const clock = bar.querySelector("time");
    const date = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric" });
    function tick() { clock.textContent = date.format(new Date()); }
    tick();
    const timer = window.setInterval(tick, 60000);
    const input = bar.querySelector("input");
    const out = bar.querySelector("output");
    let last;
    let wait = 0;
    function reset() {
        window.clearTimeout(wait);
        last?.classList.remove("ops-found");
        last = undefined;
        out.textContent = "";
    }
    function find(dir) {
        const term = input.value.trim().toLocaleLowerCase("id-ID");
        if (!term) {
            reset();
            return;
        }
        const panel = document.querySelector(".bbm-app-main,.workspace-body,main.wrap,.bbm-app-content,main");
        if (!panel)
            return;
        const choices = Array.from(panel.querySelectorAll("th,td,h1,h2,h3,h4,article.stat-card,.card h3,.card strong,.bbm-summary-card-v468,.bbm-kas-bank-card-v103,label,button,a,p,dt,dd,li,[role=tab]"));
        const found = choices.filter(el => el.textContent?.toLocaleLowerCase("id-ID").includes(term) &&
            !el.closest("[hidden],[aria-hidden=true],dialog,.ops-tools") && el.getClientRects().length && getComputedStyle(el).visibility === "visible");
        const index = last ? found.indexOf(last) : -1;
        reset();
        if (!found.length) {
            out.textContent = "0 hasil";
            return;
        }
        const n = index < 0 ? (dir < 0 ? found.length - 1 : 0) : (index + dir + found.length) % found.length;
        last = found[n];
        last.classList.add("ops-found");
        last.scrollIntoView({ block: "center", inline: "nearest" });
        out.textContent = (n + 1) + "/" + found.length;
    }
    input.oninput = () => { reset(); if (input.value.trim().length >= 2)
        wait = window.setTimeout(() => find(1), 350); };
    input.onkeydown = e => {
        if (e.key === "Escape") {
            input.value = "";
            reset();
        }
        if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            find(e.shiftKey ? -1 : 1);
        }
    };
    return () => { reset(); window.clearInterval(timer); bar.remove(); };
}

mountPageTools856(document.querySelector(".top>.wrap"));
const links=Array.from(document.querySelectorAll(".ops-nav a"));
function activeSection(){
 const offset=document.querySelector(".top").offsetHeight+30;
 let selected=links[0];
 for(const link of links){
   const section=document.querySelector(link.hash);
   link.hidden=!!section.hidden;
   if(!link.hidden && section.getBoundingClientRect().top<=offset)selected=link;
 }
 if(window.scrollY>0 && window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-2)selected=links[links.length-1];
 for(const link of links){
   if(link===selected)link.setAttribute("aria-current","page");
   else link.removeAttribute("aria-current");
 }
}
activeSection();
window.addEventListener("scroll",activeSection,{passive:true});
})();