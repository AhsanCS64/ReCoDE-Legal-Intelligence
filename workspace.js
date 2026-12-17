export default function({parentElement, data, setTriggerValue}) {
  const root = parentElement.querySelector('#app')
  const passages = data.passages
  const countries = {BD:'Bangladesh', IN:'India', PK:'Pakistan', US:'United States', UK:'United Kingdom'}
  const examples = ['What are my rights after arrest?', 'মত প্রকাশের স্বাধীনতা কী?', 'Preventive detention']
  const scenarios = {
    'detention-stop': ['Arrest after a protest', 'A student is taken into custody after a peaceful march in Dhaka. The family needs to establish when the arrest occurred and whether the student could contact a lawyer.', 'bd-33-1-2'],
    'speech-letter': ['A letter to the editor', 'A local paper receives an objection to a published letter about public spending. The editor needs to document the publication and investigate the alleged restriction.', 'bd-39'],
    'preventive-grounds': ['A preventive detention order', 'A family disputes whether the grounds for a preventive detention order were communicated. Find supporting evidence and check the relevant safeguards.', 'bd-33-5-6']
  }
  const state = root.workspace ??= {
    page:'search', country:'', query:'', ranked:null, browse:false, limit:5, adapted:false,
    profile:'detention-stop', budget:6, witness:true, record:true, run:null, policy:'agent'
  }
  const paths = {
    scales:'M12 3v17M7 21h10M3 7l9-2 9 2M5 7l-4 9h8L5 7Zm14 0-4 9h8l-4-9ZM1 16q4 5 8 0m6 0q4 5 8 0',
    search:'M17 17l5 5M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0',
    book:'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
    case:'M3 7h18v14H3zM8 7V4h8v3M3 12q9 4 18 0M12 13v3',
    info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.5',
    globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
    down:'M6 9l6 6 6-6', arrow:'M4 12h16m-6-6 6 6-6 6', ext:'M5 19 19 5M6 5h13v13',
    close:'M6 6l12 12M18 6 6 18', check:'M4 12l5 5L20 6',
    tune:'M3 7h5m4 0h9M3 17h10m4 0h4M8 4v6h4V4zM13 14v6h4v-6z'
  }
  function icon(name, size=18) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
  }
  function escape(value) {
    const span = document.createElement('span')
    span.textContent = value
    return span.innerHTML.replaceAll('"','&quot;')
  }
  const $ = selector => root.querySelector(selector)
  const flag = code => `<span aria-hidden="true" class="flag ${code}"></span>`
  const options = (values,current) => Object.entries(values).map(([id,name])=>
    `<option value="${id}" ${id===current?'selected':''}>${escape(name)}</option>`).join('')
  const header = () => `<header><div class="wrap top">
    <button class="brand" data-action="home">${icon('scales',33)}ReCoDE</button>
    <nav><button class="${state.page==='search'?'active':''}" data-action="research">${icon('search')}Legal search</button>
    <button class="${state.page==='sim'?'active':''}" data-action="sim">${icon('case')}Case simulator</button>
    <button class="about" data-action="about">${icon('info',17)}About</button></nav>
  </div></header>`
  function form() {
    return `<form class="searchbar">
      <label class="location">${state.country ? flag(state.country) : icon('globe',20)}
        <select aria-label="Jurisdiction" id="country">${options({'':'All jurisdictions',...countries},state.country)}</select>${icon('down',16)}</label>
      <input aria-label="Legal question" id="query" maxlength="500" required autocomplete="off" placeholder="Ask a question in English or বাংলা" value="${escape(state.query)}">
      ${state.query?`<button type="button" aria-label="Clear search" data-action="clear">${icon('close')}</button>`:''}
      <button class="primary" type="submit" ${state.pending?'disabled':''}>${icon('search',19)} Search</button>
    </form>`
  }
  function landing() {
    return `<section class="hero">
      <img class="court" src="app/static/dhaka.png" alt="Illustration of the Supreme Court of Bangladesh in Dhaka">
      <div class="intro"><div class="kicker">Legal intelligence</div>
      <h1>Explore your<br><em>constitutional rights.</em></h1>
      <p>Search freedom of expression and detention safeguards<br class="wide"> across five jurisdictions in English or Bangla.</p></div>
      </section>${form()}
      <div class="examples"><span>Try asking</span>${examples.map((q,i)=>`<button data-action="example" data-key="${i}">${q}${icon('ext',13)}</button>`).join('')}</div>
      <section class="collection"><div class="section-title"><h2>Browse by jurisdiction</h2><button data-action="browse">View all provisions ${icon('arrow',16)}</button></div>
      <div class="cards">${Object.entries(countries).map(([code,country])=>`
        <button class="card" data-action="browse" data-key="${code}"><span class="row">${flag(code)}${icon('arrow')}</span>
        <strong>${country}</strong><small>${Object.values(passages).filter(p=>p.country_code===code).length} provisions</small></button>`).join('')}</div></section>`
  }
  function source(p) {
    return `<article><div class="meta">${flag(p.country_code)} ${escape(p.country)} <span>·</span> ${escape(p.citation)}</div>
      <h3>${escape(p.title)}</h3><p>${escape(p.text)}</p>
      <div class="source">${escape(p.source_version)} <a href="${escape(p.source_url)}" target="_blank" rel="noopener noreferrer">Official source ${icon('ext',15)}</a></div></article>`
  }
  function message() {
    if (state.error) return `<div class="notice" role="alert">${escape(state.error)} <button data-action="retry">Try again</button></div>`
    if (state.pending) return `<div class="notice" role="status"><span class="spinner"></span> ${state.page==='sim'?'Running the preparation policy…':'Finding relevant provisions…'} The first request may take a minute while the model loads.</div>`
    return ''
  }
  function results() {
    let ids = state.ranked || Object.keys(passages)
    if (state.country) ids = ids.filter(k=>passages[k].country_code===state.country)
    if (state.ranked) {
      if (state.country) ids = ids.slice(0,3)
      else {
        const seen = new Set()
        ids = ids.filter(k=>{
          const code = passages[k].country_code
          if (seen.has(code)) return false
          seen.add(code)
          return true
        })
      }
    }
    return `<div class="inside"><button class="back" data-action="home">← Back to search</button>
      ${form()}<div class="section-title"><h2>${state.browse?'Provisions':state.country?'Closest provisions':'Top match per jurisdiction'}</h2>
      <label class="model">${icon('tune',16)}<select aria-label="Search model" id="encoder">${options({base:'Multilingual E5',adapted:'Contrastive E5'},state.adapted?'adapted':'base')}</select>${icon('down',15)}</label></div>
      ${message() || `<div class="results">${ids.slice(0,state.limit).map(k=>source(passages[k])).join('')}</div>
      ${ids.length>state.limit?'<button class="more" data-action="more">Show more provisions</button>':''}`}</div>`
  }

  function simulation() {
    const [title,story,sourceId] = scenarios[state.profile]
    const toggle = (id,label) => `<label class="toggle">${label}<input id="${id}" type="checkbox" ${state[id]?'checked':''}></label>`
    const run = state.run?.[state.policy]
    const steps = run?.trace.map(step=>`<li><b>${step.action.replaceAll('_',' ')}</b>
      <small>${step.remaining_budget} left</small><p>${escape(step.result.replace(sourceId,passages[sourceId].citation))}</p></li>`).join('')
    return `<div class="inside sim"><div class="kicker">Bangladesh · Fictional case</div>
      <h1>Case simulator</h1>
      <div class="split">
        <section class="controls"><label for="profile">Scenario</label>
          <select id="profile">${options(Object.fromEntries(Object.entries(scenarios).map(([key,s])=>[key,s[0]])),state.profile)}</select>
          <p>${story}</p><details><summary>${passages[sourceId].citation}</summary><p>${escape(passages[sourceId].text)}</p><a target="_blank" rel="noopener noreferrer" href="${escape(passages[sourceId].source_url)}">Official source ${icon('ext',15)}</a></details>
          <hr><label class="row" for="budget">Preparation budget <output>${state.budget} units</output></label>
          <input type="range" min="2" max="9" value="${state.budget}" id="budget">
          ${toggle('witness','Witness available')}${toggle('record','Record available')}
          <button class="primary" data-action="run" ${state.pending?'disabled':''}>Run simulation ${icon('arrow')}</button>
          <button class="reset" data-action="reset">Reset scenario</button>
        </section>
        <section class="trace"><h2>Preparation strategy</h2>
        ${message() || (run ? `<div class="switch">${['agent','baseline'].map(k=>`<button class="${state.policy===k?'selected':''}" data-action="policy" data-key="${k}">${k==='agent'?'Trained agent':'Fixed checklist'}</button>`).join('')}</div>
          <div class="metrics"><div>Rubric score<b>${run.rubric_score.toFixed(1)}</b></div><div>Budget used<b>${run.budget_spent} / ${run.initial_budget}</b></div><div>Steps<b>${run.steps}</b></div></div>
          <ol>${steps}</ol><p class="summary">Evidence ${run.evidence_supported?'supports the cited provision':'is insufficient or the citation is missing'}. ${run.objection_present?(run.objection_addressed?'Objection addressed.':'Objection unresolved.'):'No objection raised.'}</p>` :
          `<p>Run the trained agent and compare its decisions with a fixed checklist. Change one condition to see how the strategy adapts.</p>`)}
        <small>Scores reflect a fictional preparation rubric. They do not predict legal outcomes.</small>
        </section>
      </div></div>`
  }
  function render() {
    const content = state.page==='sim' ? simulation() : state.browse||state.query ? results() : landing()
    root.innerHTML = `${header()}<main class="wrap">${content}</main>
      <footer class="wrap">ReCoDE · Educational research only <a href="https://huggingface.co/Archmage64/ReCoDE-Legal-Intelligence" target="_blank" rel="noopener noreferrer">Models on Hugging Face ${icon('ext',14)}</a></footer>
      <dialog><button class="dismiss" data-action="dismiss" aria-label="Close">${icon('close')}</button>
        <h2>About ReCoDE</h2><p>Search 27 selected English excerpts on expression and detention in five jurisdictions using Bangla or English. Results rank by semantic similarity and can include unrelated provisions. Check the linked sources for context and updates.</p>
        <p>In the original evaluation, multilingual E5 and the contrastive adapter each ranked the labeled passage first on 17 of 20 held-out questions with a country filter. Live search also boosts wording matches for selected terms in English and Bangla. Switch models in the results to compare them.</p>
        <p>The Bangladesh simulator uses a Double DQN trained on fictional preparation scenarios. Each action spends time or gathers evidence. The same case seed lets you compare strategies under matching conditions.</p>
        <p>This pilot is for education. For advice about a real case, consult a qualified lawyer.</p>
        <a target="_blank" rel="noopener noreferrer" href="https://github.com/AhsanCS64/ReCoDE-Legal-Intelligence">View project code ${icon('ext',16)}</a>
      </dialog>`
  }
  function request() {
    state.error = null
    state.pending = crypto.randomUUID()
    const payload = state.page==='sim'
      ? {kind:'simulation', profile:state.profile, budget:state.budget, witness:state.witness, record:state.record}
      : {kind:'search', query:state.query, adapted:state.adapted}
    render()
    setTriggerValue('request', {id:state.pending,...payload})
  }
  function submit(query) {
    if (!query.trim()) return $('#query').focus()
    Object.assign(state,{query:query.trim(),browse:false,limit:5,ranked:null})
    request()
  }
  root.onsubmit = e => { e.preventDefault(); submit($('#query').value) }
  root.oninput = e => {
    if (e.target.id==='budget') $('output').textContent = e.target.value + ' units'
  }
  root.onchange = e => {
    const {id,value,checked} = e.target
    if (id==='country') {
      state.country = value
      if (state.browse || state.ranked) {
        const input = $('#query').value
        render()
        $('#query').value = input
      } else $('.location').firstElementChild.outerHTML = value ? flag(value) : icon('globe',20)
    }
    if (id==='encoder') {
      state.adapted = value==='adapted'
      if (state.query) request()
    }
    if (['profile','budget','witness','record'].includes(id)) {
      state[id] = id==='budget'?Number(value):id==='profile'?value:checked
      state.run = null
      state.pending = null
      state.error = null
      const trace = $('.trace')
      trace.innerHTML = '<h2>Preparation strategy</h2><p>Run the simulation to see the updated strategy.</p>'
      $('.controls .primary').disabled = false
      if (id==='profile') render()
    }
  }
  root.onclick = e => {
    const button = e.target.closest('[data-action]')
    if (!button) return
    const {action,key} = button.dataset
    switch(action) {
      case 'about': return $('dialog').showModal()
      case 'dismiss': return $('dialog').close()
      case 'example': return submit(examples[key])
      case 'clear': case 'home':
        Object.assign(state,{country:'',query:'',browse:false,ranked:null,limit:5})
        // Fall through to restore the search view.
      case 'research':
        Object.assign(state,{page:'search',pending:null,error:null})
        if (state.query && !state.ranked) return request()
        break
      case 'browse': Object.assign(state,{browse:true,country:key||'',limit:5}); break
      case 'more': state.limit+=5; break
      case 'reset': Object.assign(state,{profile:'detention-stop',budget:6,witness:true,record:true})
        // Fall through to rerun the default case.
      case 'sim':
        Object.assign(state,{page:'sim',policy:'agent',run:null})
        return request()
      case 'run': case 'retry': return request()
      case 'policy': state.policy=key; break
    }
    render()
  }
  if (data.answer && state.pending===data.answer.id) {
    state.pending = null
    state.error = data.answer.error
    if (data.answer.kind==='simulation') state.run = data.answer.run
    else state.ranked = data.answer.ranked
    render()
  } else if (!root.children.length) render()
}
