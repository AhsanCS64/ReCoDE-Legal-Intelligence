export default function({parentElement, data, setTriggerValue}) {
  const root = parentElement.querySelector('#app')
  const passages = data.passages
  const appName = `<span class="app-name" lang="bn" translate="no">${escape(data.appName)}</span>`
  const catalog = data.catalog
  const countries = {BD:'Bangladesh', IN:'India', PK:'Pakistan', US:'United States', UK:'United Kingdom'}
  const examples = ['Can I vote at 18?', 'মত প্রকাশের স্বাধীনতা কী?', 'Can police search my home?']
  const scenarios = {
    'detention-stop': {
      title:'Arrest after a protest', source:'bd-33-1-2', context:['bd-39','bd-33-3-4'],
      story:'After a peaceful march in Dhaka, officers detain Rafi, a student who spoke at the rally. His family says he asked for a lawyer. Establish when custody began and what happened to his request.',
      issue:'Did Rafi have an opportunity to consult a lawyer after arrest?',
      timeline:'The march ended at 4 pm. Rafi’s family received a call from the station at 7 pm.',
      witness:'A classmate saw officers take Rafi away at 4:15 pm and heard him ask to call his lawyer.',
      record:'The custody log records arrival at 4:40 pm and a request for counsel at 5 pm. The response field is blank.',
      objection:'The station says Rafi came voluntarily and could have called a lawyer later.',
      reply:'Ask the station to account for the custody period and produce its call log. A request alone cannot establish whether access was granted.',
      gap:'The time of any consultation and the legal basis for custody remain unclear.',
      request:'Request a review of the custody timeline and access to counsel.',
      decision:'The panel asks the station to preserve its custody and call logs and explain when Rafi was free to leave and how it handled his request for counsel.',
      contextNote:'Article 39 gives the speech context. Check Article 33(3) for exceptions before applying the ordinary arrest safeguards.'
    },
    'speech-letter': {
      title:'A letter to the editor', source:'bd-39', context:[],
      story:'A Dhaka newspaper prints Mira’s letter questioning public spending. A local official orders the editor to withdraw it. Establish what was published and what justification the official offered.',
      issue:'What grounds did the official give for restricting the letter?',
      timeline:'The letter appeared on Monday. The editor received a withdrawal request on Tuesday.',
      witness:'The editor recalls the official citing public order over the phone without identifying a law.',
      record:'The signed withdrawal notice quotes the letter and cites public order. It names no statutory provision.',
      objection:'The official argues that publication could disrupt public order.',
      reply:'Ask for the legal authority and the facts linking the letter to the alleged disruption.',
      gap:'The specific legal authority and evidence of a public order risk remain unclear.',
      request:'Request the legal and factual basis for withdrawing the letter.',
      decision:'The panel asks the official to produce the authority for the withdrawal order and explain what public order risk the letter posed.'
    },
    'preventive-grounds': {
      title:'A preventive detention order', source:'bd-33-5-6', context:['bd-33-3-4'],
      story:'Nadia receives a preventive detention order. Her family says the papers give no reasons. Establish what was delivered and whether she could challenge the order.',
      issue:'What grounds and opportunity to respond did Nadia receive?',
      timeline:'The order was served on 4 June. A family member requested the grounds on 6 June.',
      witness:'Nadia’s sister saw the order handed over without a separate statement of grounds.',
      record:'The delivery register lists the order only. It contains no later entry for a statement of grounds.',
      objection:'The authority says disclosure of some facts would harm the public interest.',
      reply:'Ask which facts were withheld and what grounds could still be communicated to allow a response.',
      gap:'Any later communication of grounds and opportunity to make a representation remain unverified.',
      request:'Request a review of how the grounds and the opportunity to respond were communicated.',
      decision:'The panel requests a record of the grounds communicated to Nadia, the dates of delivery and the opportunity she had to respond.',
      contextNote:'Check the separate provisions on preventive detention and review.'
    }
  }
  const actions = {
    check_timeline:['Check timeline','Establish the sequence and unlock the record search.'],
    interview_witness:['Interview witness','Seek a first-hand account.'],
    obtain_record:['Obtain record','Look for documentary evidence.'],
    verify_provision:['Check source','Review the selected reference for your argument.'],
    address_objection:['Address objection','Respond using your source and evidence.'],
    corroborate_evidence:['Corroborate evidence','Check the evidence against the case file.'],
    submit_argument:['Submit argument','Close preparation and review the case.']
  }
  const policies = {manual:'Your decisions',agent:'Trained agent',baseline:'Fixed checklist'}
  const policyLabel = key => key==='agent' && state.run?.agent_type==='heuristic' ? 'Strategy guide' : policies[key]
  const state = root.workspace ??= {
    page:'search', country:'BD', query:'', ranked:null, browse:false, limit:5, adapted:false,
    profile:null, budget:6, witness:true, record:true, run:null, policy:'manual', moves:[],
    draft:{story:''}, edited:{}, matches:[], file:null
  }
  const paths = {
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
    <button class="brand" data-action="home"><img src="app/static/constitution-mark.png" alt="" width="48" height="48">${appName}</button>
    <nav><button class="${state.page==='search'?'active':''}" data-action="research">${icon('search')}Legal search</button>
    <button class="${['sim','builder'].includes(state.page)?'active':''}" data-action="sim">${icon('case')}Case simulator</button>
    <button class="${state.page==='methods'?'active':''}" ${state.page==='methods'?'aria-current="page"':''} data-action="methods">How it works</button>
    <button class="about" data-action="about">${icon('info',17)}About</button></nav>
  </div></header>`
  function form() {
    return `<form class="searchbar">
      <label class="location">${state.country ? flag(state.country) : icon('globe',20)}
        <select aria-label="Jurisdiction" id="country">${options({'':'All jurisdictions',...countries},state.country)}</select>${icon('down',16)}</label>
      <input aria-label="Legal question" id="query" maxlength="500" required autocomplete="off" placeholder="Ask a question in English or বাংলা" value="${escape(state.query)}">
      ${state.query?`<button type="button" aria-label="Clear search" data-action="clear">${icon('close')}</button>`:''}
      <button class="primary" type="submit" ${state.pending?'disabled':''}>${icon('search',19)} Search</button>
    </form>${data.hasAI?'<small class="search-info">An external AI service processes your question and the matching passages.</small>':''}`
  }
  function landing() {
    return `<section class="hero">
      <img class="court" src="app/static/dhaka.png" alt="Illustration of the Supreme Court of Bangladesh in Dhaka">
      <div class="intro"><div class="kicker">Legal intelligence</div>
      <h1>Explore your<br><em>constitutional rights.</em></h1>
      <p>Explore constitutional texts across five jurisdictions in English or বাংলা.<br class="wide"> Find a provision or ask a question in your own words.</p></div>
      </section>${form()}
      <div class="examples"><span>Try asking</span>${examples.map((q,i)=>`<button data-action="example" data-key="${i}">${q}${icon('ext',13)}</button>`).join('')}</div>
      <section class="collection"><div class="section-title"><h2>Browse by jurisdiction</h2><button data-action="browse">View all provisions ${icon('arrow',16)}</button></div>
      <div class="cards">${Object.entries(countries).map(([code,country])=>`
        <button class="card" data-action="browse" data-key="${code}"><span class="row">${flag(code)}${icon('arrow')}</span>
        <strong>${country}</strong><small>${code==='UK'?'Key constitutional statutes':code==='US'?'Constitution & amendments':'Constitution & schedules'}</small></button>`).join('')}</div></section>`
  }
  function source(p) {
    return `<article><div class="meta">${flag(p.country_code)} ${escape(p.country)} <span>·</span> ${escape(p.citation)}</div>
      <h3>${escape(p.title)}</h3>${p.text.length>950?`<details><summary>Read full text</summary><p>${escape(p.text)}</p></details>`:`<p>${escape(p.text)}</p>`}
      <div class="source">${escape(p.source_version)} <a href="${escape(p.source_url)}" target="_blank" rel="noopener noreferrer">Official source ${icon('ext',15)}</a></div></article>`
  }
  function message() {
    if (state.error) return `<div class="notice" role="alert">${escape(state.error)} <button data-action="retry">Try again</button></div>`
    if (state.pending) {
      const loading = state.page!=='sim' ? 'Finding relevant articles and preparing your answer…' :
        state.moves.at(-1)==='submit_argument' ? 'Reviewing your submission…' : 'Updating the case file…'
      return `<div class="notice" role="status"><span class="spinner"></span> ${loading}</div>`
    }
    return ''
  }
  function explanation() {
    const answer = state.explanation
    if (state.pending || state.error || state.browse) return ''
    const links = (answer?.sources || []).map(key=>{
      const p = catalog[key]
      return `<a href="${escape(p.source_url)}" target="_blank" rel="noopener noreferrer">${escape(p.citation)} ${icon('ext',14)}</a>`
    })
    return `<section class="answer" aria-live="polite">
      <div class="kicker">${countries[state.country || 'BD']} · ${escape(answer?.mode || 'Constitution')}</div>
      <p>${escape(answer?.body || 'No matching provision found. Check the article number or try different words.')}</p>
      <div class="references">${links.join('')}</div>
      ${answer?.unavailable?'<small>The AI service is unavailable. Showing local results.</small>':''}
    </section>`
  }
  function results() {
    let ids = state.ranked || Object.keys(catalog)
    if (state.country) ids = ids.filter(k=>catalog[k].country_code===state.country)
    if (state.ranked) {
      const cited = state.explanation?.sources || []
      ids = [...new Set([...cited, ...ids])]
      if (state.country) ids = ids.slice(0,12)
      else {
        const seen = new Set()
        ids = ids.filter(k=>{
          const code = catalog[k].country_code
          if (seen.has(code) && !cited.includes(k)) return false
          seen.add(code)
          return true
        })
      }
    }
    return `<div class="inside"><button class="back" data-action="home">← Back to search</button>
      ${form()}${explanation()}<div class="section-title"><h2>${state.browse?'Provisions':state.country?'Relevant articles':'Relevant provisions'}</h2>
      <label class="model">${icon('tune',16)}<select aria-label="Search model" id="encoder">${options({base:'Multilingual E5',adapted:'Contrastive E5'},state.adapted?'adapted':'base')}</select>${icon('down',15)}</label></div>
      ${!state.browse && !state.pending && state.fallback ? '<p class="hint">The semantic model is unavailable. Showing local keyword matches.</p>':''}
      ${!state.country || state.country==='UK'?'<p class="hint">U.K. coverage includes ten constitutional statutes. Contains public sector information licensed under the Open Government Licence v3.0.</p>':''}
      ${message() || `<div class="results">${ids.slice(0,state.limit).map(k=>source(catalog[k])).join('')}</div>
      ${!ids.length && state.country && state.country!=='BD'?'<p>No matching excerpts found.</p>':''}
      ${ids.length>state.limit?'<button class="more" data-action="more">Show more provisions</button>':''}`}</div>`
  }


  function lawPreview(law) {
    const title = law.id?.startsWith('law-') ? 'Ministry search excerpt' : 'Read the provision'
    const link = `<a href="${escape(law.source_url)}" target="_blank" rel="noopener noreferrer">Official text ${icon('ext',15)}</a>`
    if (!law.text) return `<p>${link}</p>`
    return `<details class="tip" ${law.id?'open':''}><summary>${title}</summary><p>${escape(law.text)}</p>${link}</details>`
  }
  function extractFacts(story) {
    const sentences = story.split(/(?<=[.!?।])\s*|\n+/u).filter(Boolean)
    const find = (pattern,negative) => sentences.filter(s=>pattern.test(s) && !negative?.test(s)).join(' ').slice(0,700)
    return {
      timeline:find(/\b(?:\d{1,2}[:.]\d{2}|yesterday|today|hours?|days?|morning|evening|later|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|[০-৯]|সকাল|বিকেল|রাত|ঘণ্টা|দিন পর|গতকাল/i),
      witness:find(/witness|saw |heard |testif|observed |eyewitness|সাক্ষী|দেখে|শুনে|প্রত্যক্ষ/i,/no (?:eye)?witness|unavailable|সাক্ষী নেই|দেখেনি/i),
      record:find(/footage|\bvideo|document|notice|register|receipt|record|logbook|email|message|photograph|cctv|ছবি|ভিডিও|নোটিশ|নথি|রেকর্ড|দলিল|ফুটেজ|বার্তা|সিসিটিভি/i,/no (?:\w+ )?(?:record|footage|video|document)|missing|unavailable|নেই|পাওয়া যায়নি/i),
      objection:find(/object(?:s|ed|ion)?\b|den(?:y|ies|ied)\b|claims?|argue|allege|(?:landlord|employer|seller|authority|police|other side)[^.!?।]{0,90}\b(?:says|said)\b|আপত্তি|অস্বীকার|দাবি|যুক্তি/i),
      issue:find(/[?？]/),
    }
  }

  function caseBuilder() {
    const draft = state.draft
    const sampleList = Object.entries(scenarios).map(([key,s])=>
      `<button class="sample" data-action="sample" data-key="${key}">${s.title} ${icon('arrow',15)}</button>`).join('')
    const textField = (key,title,hint,rows=2) => `<label class="field">${title}
      <textarea data-field="${key}" rows="${rows}" maxlength="700" placeholder="${hint}">${escape(draft[key]||'')}</textarea></label>`
    const sourceChoices = Object.fromEntries(state.matches.map(law=>[law.id,law.citation]))
    sourceChoices.none = 'Continue without a citation'
    const ready = !!state.lookup
    const selected = state.matches.find(law=>law.id===draft.source)
    return `<div class="inside sim builder"><div class="kicker">Case simulator</div>
      <h1>Build your own case</h1>
      <div class="builderActions">
        ${state.profile?`<button class="back" data-action="resume">← Resume simulation</button>`:''}
        ${draft.story?'<button class="back" data-action="new">New case</button>':''}
      </div>
      <div class="split">
      <section class="controls">
        <form id="narrative">
          <label for="story">What happened?</label>
          <p>Describe the events, evidence and disputed facts in English or বাংলা. The app looks for Bangladesh laws using search terms from your account. Use fictional names and omit identifying details.</p>
          ${data.hasAI?'<small>An external AI service processes the details and sources when you build or submit a case.</small>':''}
          <textarea id="story" data-field="story" maxlength="2000" required rows="8" placeholder="ঘটনাটি নিজের ভাষায় লিখুন…&#10;&#10;For example, a student journalist was stopped after taking photos. A shopkeeper saw the incident.">${escape(draft.story)}</textarea>
          <button type="submit" class="primary" ${state.pending?'disabled':''}>${ready?'Refresh suggestions':'Build case'} ${icon('arrow')}</button>
        </form>
        ${state.pending?'<div class="notice" role="status"><span class="spinner"></span>Finding sources and preparing the scenario…</div>':''}
        ${state.error?`<p role="alert">${escape(state.error)}</p>`:''}
        <hr><h3>Practice cases</h3>${sampleList}
      </section>
      <section class="trace" id="review">
        ${ready?`<form id="details">
          <h2>Review your case</h2>
          ${state.scenario?`<h3>${escape(state.scenario.title)}</h3><p>${escape(state.scenario.brief)}</p>
            ${state.scenario.assumptions?`<p><b>Fictional setup</b> · ${escape(state.scenario.assumptions)}</p>`:''}`:
            '<p>Review the suggested sources and facts extracted from your account.</p>'}
          <label class="field">Source for this exercise
            <select id="matchSource">${options(sourceChoices,draft.source)}</select></label>
          ${state.lookup==='unavailable'?'<p role="status">The Ministry search could not respond. You can retry or prepare the case with the sources available.</p>':''}
          ${selected?`${lawPreview(selected)}<small>These are candidate sources. Review the official text and choose the one that best fits the issue.</small>`:
            `<p>${state.matches.length?'No source selected.':'No close match found in the available sources.'} You can still prepare evidence and submit a case file for review.</p>`}
          <p><a href="https://bdlaws.minlaw.gov.bd/laws-of-bangladesh.html" target="_blank" rel="noopener noreferrer">Laws of Bangladesh index ${icon('ext',15)}</a></p>
          ${textField('issue','Question or goal','What should the panel examine?',1)}
          ${textField('timeline','Timeline','What happened first? What followed?')}
          <p>Enter what each lead could reveal. A blank witness or record field makes that evidence unavailable. Leave the objection empty if there is none.</p>
          ${textField('witness','Witness account','What did someone see or hear?')}
          ${textField('record','Document or recording','What does the record show?')}
          ${textField('objection','Opposing argument','What does the other side dispute?')}
          ${textField('reply','Possible response','How could the evidence answer this objection?')}
          <small id="evidenceNote" ${draft.witness?.trim() || draft.record?.trim()?'hidden':''}>Without a witness or a record you can practice an incomplete submission. Add at least one lead to build a supported argument.</small>
          <button class="primary" type="submit">Start simulation ${icon('arrow')}</button>
        </form>`:`<img class="builderArt" src="app/static/dhaka.png" alt="">
          <h2>From facts to decisions</h2>
          <p>Start with your own account. Review the witness statements, records and objections picked out of your text, then decide how to spend your preparation budget.</p>
          <p>Compare your choices with the trained preparation agent and the fixed checklist.</p>`}
      </section></div></div>`
  }

  function matchStory() {
    const draft = state.draft
    if (!draft.story.trim()) {
      $('#story').setCustomValidity('Describe the case first.')
      return $('#story').reportValidity()
    }
    state.error = null
    state.pending = crypto.randomUUID()
    state.matches = []
    state.lookup = null
    render()
    setTriggerValue('request',{kind:'match',story:draft.story.trim(),id:state.pending})
  }

  function loadMatches(matches, lookup, scenario) {
    const draft = state.draft
    const extracted = extractFacts(draft.story)
    for (const [key,value] of Object.entries(extracted)) {
      if (!state.edited[key]) draft[key] = scenario?.[key] || value
    }
    if (!state.edited.reply) draft.reply = scenario?.reply || ''
    state.scenario = scenario
    state.matches = matches
    state.lookup = lookup
    if (!state.edited.source || (draft.source!=='none' && !matches.some(law=>law.id===draft.source))) {
      draft.source = scenario?.source_id || matches[0]?.id || 'none'
    }
  }

  function startCustom() {
    const draft = state.draft
    const law = state.matches.find(candidate=>candidate.id===draft.source)
    const text = key=>escape(draft[key]?.trim()||'')
    const issue = text('issue') || 'Which facts support the account, and what still needs checking?'
    const scenario = state.scenario
    const caseInput = Object.fromEntries(['story','issue','timeline','witness','record','objection','reply']
      .map(key=>[key,draft[key]?.trim() || '']))
    const file = {
      source:law?.id || 'none', law, story:text('story'), issue, objection:text('objection'), context:[],
      caseInput, scenario,
      timeline:text('timeline') || 'Sequence reviewed from the account. Exact times still need confirmation.',
      witness:text('witness'), record:text('record'),
      reply:text('reply') || 'Compare the opposing account with the collected evidence and request clarification of the discrepancy.',
      gap:escape(scenario?.next_question || law?.guide || 'Which parts of this account can be independently confirmed?'),
      request:'Request a review of the facts and supporting material.',
      decision:'The panel accepts the request for further review and asks for independent verification of the submitted material.',
      reference:law ? escape(law.citation) : 'No citation selected'
    }
    Object.assign(state,{file,profile:'custom',page:'sim',witness:!!file.witness,record:!!file.record,
      moves:[],policy:'manual',run:null,budget:6})
    request()
    $('.sim').scrollIntoView({block:'start'})
  }
  function investigation(run, file) {
    const reference = file.reference || passages[file.source].citation
    const done = new Set(run.trace.map(step=>step.action))
    const remaining = run.initial_budget-run.budget_spent
    const evidence = run.witness_found || run.record_found
    const reasons = {
      obtain_record:'Check the timeline first.',
      address_objection:'Check the source and collect evidence first.',
      corroborate_evidence:'Collect a witness statement or record first.'
    }
    const facts = {
      check_timeline:file.timeline,
      interview_witness:run.witness_found ? file.witness : 'The witness could not be reached.',
      obtain_record:run.record_found ? file.record : 'The requested record was unavailable.',
      verify_provision:`${reference} selected for the simulated argument.`,
      address_objection:file.reply,
      corroborate_evidence:'The supporting material was cross-checked in the exercise.',
      submit_argument:'Preparation closed.'
    }
    const canChoose = state.policy==='manual' && !run.submitted
    const choices = !canChoose ? '' : Object.entries(actions).filter(([name])=>name!=='submit_argument' && !done.has(name) &&
      (name!=='address_objection' || run.objection_present))
      .map(([name,[title,hint]])=>{
        const cost = state.run.costs[name]
        const locked = !run.available.includes(name)
        const reason = cost>remaining ? 'Insufficient budget.' : file.source==='none' &&
          (name==='verify_provision' || name==='address_objection') ? 'A source is needed for this step.' : reasons[name]
        const unavailable = (name==='interview_witness' && !state.witness) || (name==='obtain_record' && !state.record)
        return `<button class="choice" data-action="move" data-key="${name}" ${locked?'disabled':''}>
          <span class="row">${title}<span class="cost">${cost} ${cost===1?'unit':'units'}</span></span>
          <small>${locked?reason:unavailable?'Unavailable in this run. An attempt still costs time.':
            (name==='verify_provision' && file.scenario ? reference : escape(file.scenario?.choices?.[name] || hint))}</small></button>`
      }).join('')
    const last = run.trace.at(-1)
    const suggest = run.suggestion
    const progress = `<div class="row progress"><strong>${remaining} of ${run.initial_budget} units left</strong><span>${run.steps} ${run.steps===1?'step':'steps'} taken</span></div>
      <div class="meter">${Array.from({length:run.initial_budget},(_,i)=>`<span class="${i<remaining?'filled':''}"></span>`).join('')}</div>`
    const log = `<ol class="log">${run.trace.map(step=>`<li><b>${actions[step.action][0]}</b><small>${step.remaining_budget} left</small><p>${facts[step.action]}</p></li>`).join('')}</ol>`
    if (canChoose) {
      return `${progress}
        ${last?`<div class="discovery" role="status"><b>${actions[last.action][0]}</b><p>${facts[last.action]}</p></div>`:''}
        <h3>${run.available.length===1?'Ready to submit':'Choose your next action'}</h3>
        <p class="hint">${run.available.length===1?'You have no further actions within budget. Submit or undo your last step.':'Each action uses part of your budget. Submit whenever you’re ready.'}</p>
        ${run.available.length>1?`<div class="choices">${choices}</div>`:''}
        <div class="finish"><button class="primary" data-action="move" data-key="submit_argument">Submit argument ${icon('arrow')}</button>
          ${last?'<button data-action="undo">Undo last step</button>':''}</div>
        ${suggest?`<details class="tip"><summary>See suggested next action</summary><p>${actions[suggest][0]} · ${actions[suggest][1]}</p></details>`:''}
        ${caseFile(run,file,done)}
        ${last?`<details class="tip"><summary>Review your steps (${run.steps})</summary>${log}</details>`:''}`
    }
    const objection = run.objection_present && !run.objection_addressed
    const status = !run.evidence_supported ? 'Submission returned' : objection ? 'Review adjourned' : 'Request granted'
    const decision = !run.evidence_supported
      ? 'The panel returns the file for more preparation before considering the request.'
      : objection
        ? 'The panel postpones its decision and invites a response to the objection.'
        : file.decision
    const missing = [
      !run.source_verified && (file.source==='none' ? 'Find a suitable source before resubmitting.' : 'Choose “Check source” to include the reference in your argument.'),
      !evidence && 'Obtain a witness statement or a record.',
      objection && 'Answer the objection using the citation and the evidence.'
    ].filter(Boolean)
    const scoreRows = [
      ['Timeline',done.has('check_timeline'),0.6],['Witness',run.witness_found,2.2],
      ['Record',run.record_found,3.4],['Source',run.source_verified,2.1],
      ['Supported argument',run.evidence_supported,1.8],['Objection addressed',run.objection_addressed,2.9],
      ['Corroboration',done.has('corroborate_evidence'),1.3]
    ]
    const argument = [
      file.reference && file.issue,
      run.source_verified ? `Citing ${reference}, we ${file.request[0].toLowerCase()+file.request.slice(1)}` : 'The submission has no citation.',
      done.has('check_timeline') && file.timeline,
      run.witness_found && file.witness,
      run.record_found && file.record,
      !evidence && 'No witness statement or documentary record was secured.',
      run.objection_addressed && file.reply
    ].filter(Boolean).join(' ')
    const comparison = Object.entries(policies).filter(([key])=>state.run[key] && (key!=='manual'||state.run.manual.submitted))
      .map(([key])=>{
        const result = state.run[key]
        return `<tr class="${key===state.policy?'current':''}"><th scope="row">${policyLabel(key)}</th><td>${result.rubric_score.toFixed(1)}</td><td>${result.budget_spent}</td><td>${result.steps}</td><td>${(result.rubric_score-0.18*result.budget_spent).toFixed(2)}</td></tr>`
      }).join('')
    const ruling = state.policy==='manual' ? state.outcome : null
    const rulingSources = ruling?.sources.map(p=>`<a href="${escape(p.url)}" target="_blank" rel="noopener noreferrer">${escape(p.citation)} ${icon('ext',14)}</a>`).join('')
    return `${state.policy==='manual'?'':`<section class="strategy-replay" aria-label="Preparation replay">
      <h3>${policyLabel(state.policy)} decisions</h3>
      <p>Replay using the same starting budget, evidence and source as your case.</p>
      ${log}</section>`}
      <div class="outcome" role="status"><div class="kicker">Fictional panel decision</div><h2>${ruling?escape(ruling.decision):status}</h2>
      ${ruling?`<p>${escape(ruling.reasoning)}</p><p><b>Effect of your choices</b> · ${escape(ruling.choice_effect)}</p>
        <p><b>What happens next</b> · ${escape(ruling.next_steps)}</p>${rulingSources || ''}`:
        `<p>${decision}</p><p>${missing.join(' ') || 'The panel reviewed your evidence, source and response.'}</p>
        ${file.caseInput && data.hasAI && state.policy==='manual'?'<small>Showing the checklist outcome because the AI decision was unavailable.</small>':''}`}</div>
      <div class="metrics"><div>Preparation score<b>${run.rubric_score.toFixed(1)}</b></div><div>Budget used<b>${run.budget_spent} / ${run.initial_budget}</b></div><div>Steps<b>${run.steps}</b></div></div>
      <h3>Submitted argument</h3><p class="argument">${argument}</p>
      <p class="hint"><b>Open question</b> · ${file.gap}</p>
      ${state.policy==='manual'?'<div class="finish"><button class="primary" data-action="undo">Revise argument</button><button data-action="restart">Start over</button></div>':''}
      <h3>Strategy comparison</h3>
      <div class="scoretable"><table><thead><tr><th>Strategy</th><th>Score</th><th>Spent</th><th>Steps</th><th>Return</th></tr></thead><tbody>${comparison}</tbody></table></div>
      <small>The preparation score adds points for the work shown below. The fictional ruling is evaluated separately. Return subtracts 0.18 points per budget unit spent so you can compare strategies under the same conditions.</small>
      <details class="tip"><summary>Scoring breakdown</summary>${scoreRows.map(([name,earned,value])=>`<div class="row">${name}<span>${earned?value.toFixed(1):'0.0'} / ${value.toFixed(1)}</span></div>`).join('')}</details>
      ${caseFile(run,file,done)}${state.policy==='manual'?`<h3>Action history</h3>${log}`:''}`
  }

  function caseFile(run,file,done) {
    const items = [
      ['Timeline',done.has('check_timeline')?'Established':'Unconfirmed'],
      ['Witness',run.witness_found?'Statement obtained':state.witness?'Not interviewed':'Unavailable'],
      ['Record',run.record_found?'Obtained':state.record?'Not collected':'Unavailable'],
      [file.reference || passages[file.source].citation,run.source_verified?'Cited':'Unchecked'],
      ['Objection',!run.objection_present?'None':run.objection_addressed?'Addressed':'Open']
    ]
    return `<div class="evidence"><h3>Case file</h3>
      ${items.map(([name,value])=>`<div class="row">${name}<strong>${value}</strong></div>`).join('')}
      <p>${file.gap}</p></div>`
  }

  function simulation() {
    const custom = state.profile==='custom'
    const file = custom?state.file:scenarios[state.profile]
    const toggle = (id,label) => `<label class="toggle">${label}<input id="${id}" type="checkbox" ${state[id]?'checked':''} ${file[id]?'':'disabled'}></label>`
    const run = state.run?.[state.policy]
    return `<div class="inside sim"><div class="row"><div class="kicker">${custom?'Your case':'Bangladesh · Fictional case'}</div>
      <button class="back" data-action="builder">${custom?'Edit case':'Build your own case'} ${icon('arrow',16)}</button></div>
      <h1>Case simulator</h1>
      <div class="split">
        <section class="controls">${custom?`<h2>Case brief</h2><p>${file.reference}</p>`:`<label for="profile">Scenario</label>
          <select id="profile">${options(Object.fromEntries(Object.entries(scenarios).map(([key,s])=>[key,s.title])),state.profile)}</select>`}
          ${file.scenario?`<h3>${escape(file.scenario.title)}</h3><p>${escape(file.scenario.brief)}</p>
            ${file.scenario.assumptions?`<p><b>Fictional setup</b> · ${escape(file.scenario.assumptions)}</p>`:''}
            <details><summary>Original account</summary><p class="story">${file.story}</p></details>`:`<p class="story">${file.story}</p>`}<b>${file.issue}</b>
          ${custom?'<p>Scoring uses the leads and actions you select. Source verification and corroboration are simulated steps.</p>':''}
          <div class="objection"><strong>Objection</strong><p>${file.objection || 'No objection in this exercise.'}</p></div>
          <label class="row" for="budget">Preparation budget <output>${state.budget} units</output></label>
          <input type="range" min="2" max="9" value="${state.budget}" id="budget">
          ${toggle('witness','Witness available')}${toggle('record','Record available')}
          <small>Changing the conditions starts a fresh case. ${custom && (!file.witness||!file.record)?'Edit the case to add missing evidence.':''}</small>
          <button class="primary jump" data-action="jump">Go to decisions ${icon('arrow')}</button>
          <button class="reset" data-action="reset">Reset scenario</button>
          <hr><h3>Source material</h3>
          ${file.law ? lawPreview(file.law) : file.source==='none' ? '<p>No source is attached. You can edit the case and run the lookup again.</p>' :
          file.source==='own' ? `<p>User-provided reference · ${file.reference}</p>` :
          [file.source,...file.context].map(id=>lawPreview(passages[id])).join('')}
          ${file.contextNote?`<small>${file.contextNote}</small>`:''}
        </section>
        <section class="trace" tabindex="-1">
          <div class="switch">${Object.keys(policies).filter(key=>key!=='agent'||state.run?.agent).map(key=>`<button aria-pressed="${key===state.policy}" class="${state.policy===key?'selected':''}" data-action="policy" data-key="${key}">${policyLabel(key)}</button>`).join('')}</div>
          ${state.run?.agent_experimental?'<p class="hint">The agent learned from speech and detention exercises. Its suggestions here are experimental and address case preparation.</p>':''}
          ${message() || (run?investigation(run,file):'')}
          <small>${custom && data.hasAI?'The fictional panel considers the facts, your choices and available sources. The preparation score uses a separate checklist.':'The checklist reviews evidence, citations and any response to an objection.'}</small>
        </section>
      </div></div>`
  }
  function methodsPage() {
    return `<div class="inside methods">
      <div class="kicker">Project methods</div>
      <h1>How ${appName} was built</h1>
      <p class="methods-lead">The app combines bilingual constitutional search with a fictional Bangladesh case simulator. The search retrieves official passages. The simulator lets you prepare a case, then see how your choices affect the outcome.</p>
      <div class="method-grid">
        <article><h2>Legal search</h2>
          <p>Multilingual E5 encodes Bangla and English questions and ranks passages by similarity. Exact article numbers and bilingual keyword matches help surface specific provisions. The optional contrastive adapter learned to favour a matching passage over a difficult non-match while keeping the base encoder frozen.</p>
          <p>The app uses the retrieved passages to generate a plain-language explanation with official links. Built-in reading guides and keyword search provide fallbacks.</p></article>
        <article><h2>Case simulator</h2>
          <p>The builder finds candidate laws for a user's facts. The player chooses which evidence to gather and which sources or objections to check within a preparation budget. A generated fictional ruling explains the effect of those choices.</p>
          <p>Double DQN, a reinforcement learning method, learned which action to take in the original speech and detention exercises. It receives points for case preparation and a small penalty for each budget unit spent.</p></article>
      </div>

      <section class="method-section">
        <h2>Training and validation</h2>
        <div class="method-grid">
          <div><h3>Retrieval</h3><p>The pilot used 27 passages from five jurisdictions and 40 questions grouped into 20 bilingual families. The split was 14 training, 6 validation and 20 test questions. Related question variants stayed together. The adapter trained on 24 triplets and epoch 1 was selected using validation mean reciprocal rank.</p></div>
          <div><h3>Case preparation</h3><p>Double DQN trained for 1,800 episodes on four fictional case profiles. Two separate profiles were used for validation and three were held out for testing. The selected checkpoint was episode 1,800.</p></div>
        </div>
        <figure class="method-figure"><img src="app/static/training-curves.png" loading="lazy" alt="Contrastive training loss drops from 0.77 to about 0.01. Double DQN training and validation return rise over 1,800 episodes.">
          <figcaption>Training loss and simulated return. Dashed lines mark the checkpoints selected using validation results.</figcaption></figure>
      </section>

      <section class="method-section">
        <h2>Held-out evaluation</h2>
        <p class="methods-lead">Retrieval was tested on 10 Bangla and 10 English questions. Each search was restricted to the correct jurisdiction. The strategy policies played the same 300 synthetic test episodes.</p>
        <figure class="method-figure precision"><img src="app/static/precision-recall.png" loading="lazy" alt="At three results, BM25 achieved 16.7% precision and 50% recall. Both E5 models achieved 33.3% precision and 100% recall.">
          <figcaption>Precision@3 is the share of the three result slots containing a labelled match. Recall@3 is the share of labelled matches recovered in those slots. This test labels one match per question, so finding it yields one of three slots and full recall.</figcaption></figure>
        <figure class="method-figure"><img src="app/static/heldout-results.png" loading="lazy" alt="Both E5 models had mean reciprocal rank of 0.90 in English and 0.95 in Bangla. Double DQN averaged 7.35 simulated return, close to the greedy heuristic at 7.37.">
          <figcaption>Mean reciprocal rank rewards finding the first labelled passage earlier. Simulated return subtracts 0.18 points per budget unit from the preparation score.</figcaption></figure>
        <div class="method-grid">
          <div><h3>Search results</h3><p>Both E5 variants ranked the labelled passage first for 17 of 20 questions and in the top three for all 20. They tied at 0.925 mean reciprocal rank. BM25 reached 0.475 overall.</p></div>
          <div><h3>Strategy results</h3><p>Mean return was 7.35 for Double DQN, 7.37 for the greedy heuristic, 6.24 for the fixed checklist and 2.38 for random actions. The learned policy improved on the checklist by 1.11 points and performed similarly to the greedy heuristic.</p></div>
        </div>
      </section>
      <aside class="method-scope"><h2>What the evaluation covers</h2>
        <p>These results describe a small pilot on expression and detention. The expanded constitutional collections, generated explanations and custom case rulings were outside that benchmark. The strategy scores measure preparation in fictional cases.</p>
        <div class="references"><a href="https://github.com/AhsanCS64/ReCoDE-Legal-Intelligence" target="_blank" rel="noopener noreferrer">View source code ${icon('ext',14)}</a><a href="https://huggingface.co/Archmage64/ReCoDE-Legal-Intelligence" target="_blank" rel="noopener noreferrer">View model files ${icon('ext',14)}</a></div>
      </aside>
    </div>`
  }

  function render() {
    const content = state.page==='methods' ? methodsPage() : state.page==='builder' ? caseBuilder() : state.page==='sim' ? simulation() : state.browse||state.query ? results() : landing()
    root.innerHTML = `${header()}<main class="wrap">${content}</main>
      <footer class="wrap"><span>${appName} · Educational research only</span> <a href="https://huggingface.co/Archmage64/ReCoDE-Legal-Intelligence" target="_blank" rel="noopener noreferrer">Models on Hugging Face ${icon('ext',14)}</a></footer>
      <dialog><button class="dismiss" data-action="dismiss" aria-label="Close">${icon('close')}</button>
        <h2>About ${appName}</h2><p>Search the constitutional texts of Bangladesh, India, Pakistan and the United States, plus key U.K. constitutional statutes. The index includes historic and omitted provisions where the source edition includes them. Check the official links for amendments and context.</p>
        <p>This independent education project uses a playful illustration inspired by Salauddin Ahmed.</p>
        <p>In the original evaluation, multilingual E5 and the contrastive adapter each ranked the labeled passage first on 17 of 20 held-out questions with a country filter. Live search also boosts wording matches for selected terms in English and Bangla. Switch models in the results to compare them.</p>
        <p>Build a case in Bangla or English and find candidate legislation through the Ministry’s public search. Prepare your evidence and cite a source within a time budget, then compare your choices with the fixed checklist. The trained agent is available for the original constitutional topics. Panel decisions follow a fictional scoring rubric.</p>
        <p>This pilot is for education. For advice about a real case, consult a qualified lawyer.</p>
        <a target="_blank" rel="noopener noreferrer" href="https://github.com/AhsanCS64/ReCoDE-Legal-Intelligence">View project code ${icon('ext',16)}</a>
      </dialog>`
  }
  function request() {
    state.error = null
    if (state.page==='sim') state.outcome = null
    state.pending = crypto.randomUUID()
    const payload = state.page==='sim'
      ? {kind:'simulation', profile:state.profile, budget:state.budget, witness:state.witness,
         record:state.record, moves:state.moves, source:state.file?.source, objection:!!state.file?.objection,
         case:state.moves.at(-1)==='submit_argument'?state.file?.caseInput:undefined}
      : {kind:'search', query:state.query, adapted:state.adapted, country:state.country}
    render()
    setTriggerValue('request', {id:state.pending,...payload})
  }
  function submit(query) {
    if (!query.trim()) return $('#query').focus()
    Object.assign(state,{query:query.trim(),browse:false,limit:5,ranked:null})
    request()
  }
  root.onsubmit = e => {
    e.preventDefault()
    if (e.target.id==='narrative') return matchStory()
    if (e.target.id==='details') return startCustom()
    submit($('#query').value)
  }
  root.oninput = e => {
    if (e.target.id==='budget') $('output').textContent = e.target.value + ' units'
    const field = e.target.dataset.field
    if (field) {
      e.target.setCustomValidity('')
      state.draft[field] = e.target.value
      state.edited[field] = true
      if (field==='witness' || field==='record') {
        $('#evidenceNote').hidden = !!(state.draft.witness?.trim() || state.draft.record?.trim())
      }
      if (field==='story' && (state.pending || state.lookup || state.error)) {
        const cursor = e.target.selectionStart
        Object.assign(state,{matches:[],lookup:null,pending:null,error:null})
        render()
        $('#story').focus()
        $('#story').setSelectionRange(cursor,cursor)
      }
    }
  }
  root.onchange = e => {
    const {id,value,checked} = e.target
    if (id==='matchSource') {
      state.draft.source = value
      state.edited.source = true
      render()
      $('#matchSource').focus({preventScroll:true})
    }
    if (id==='country') {
      state.country = value
      if (state.query && !state.browse) return submit($('#query').value.trim() || state.query)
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
      state.moves = []
      state.run = null
      request()
      $('#'+id).focus({preventScroll:true})
    }
  }
  root.onclick = e => {
    const button = e.target.closest('[data-action]')
    if (!button) return
    const {action,key} = button.dataset
    switch(action) {
      case 'about': return $('dialog').showModal()
      case 'methods':
        Object.assign(state,{page:'methods',pending:null,error:null})
        render()
        $('.methods h1').scrollIntoView({block:'nearest'})
        return
      case 'dismiss': return $('dialog').close()
      case 'example': return submit(examples[key])
      case 'clear': case 'home':
        Object.assign(state,{country:'BD',query:'',browse:false,ranked:null,limit:5,explanation:null})
        // Fall through to restore the search view.
      case 'research':
        Object.assign(state,{page:'search',pending:null,error:null})
        if (state.query && !state.ranked) return request()
        break
      case 'browse': Object.assign(state,{browse:true,country:key||'',limit:5}); break
      case 'more': state.limit+=5; break
      case 'builder':
        Object.assign(state,{page:'builder',pending:null,error:null})
        render()
        $('#story').scrollIntoView({block:'center'})
        return
      case 'new':
        Object.assign(state,{page:'builder',matches:[],lookup:null,draft:{story:''},edited:{},pending:null,error:null})
        break
      case 'sample':
        Object.assign(state,{profile:key,file:null,page:'sim',policy:'manual',budget:6,witness:true,record:true,
          run:null,moves:[],pending:null,error:null})
        request()
        $('.sim').scrollIntoView({block:'start'})
        return
      case 'reset':
        Object.assign(state,{budget:6,witness:state.profile!=='custom'||!!state.file.witness,
          record:state.profile!=='custom'||!!state.file.record,policy:'manual',moves:[],run:null})
        return request()
      case 'sim':
        if (!state.profile || state.page!=='search') {
          Object.assign(state,{page:'builder',pending:null,error:null})
          break
        }
        // Resume a case after consulting the search view.
      case 'resume':
        Object.assign(state,{page:'sim',error:null})
        if (state.run && !state.pending && state.moves.length===state.run.manual.steps) break
        return request()
      case 'jump': return $('.trace').scrollIntoView({block:'start'})
      case 'move':
        if (state.pending || !state.run.manual.available.includes(key)) return
        state.moves.push(key)
        return request()
      case 'undo':
        state.moves.pop()
        return request()
      case 'restart':
        state.moves = []
        return request()
      case 'retry': return request()
      case 'policy':
        if (!state.run?.[key]) return
        state.policy=key
        break
    }
    render()
    if (action==='policy') {
      $('.switch button[aria-pressed="true"]').focus({preventScroll:true})
      $('.switch').scrollIntoView({block:'nearest'})
    }
    if (action==='resume') $('.sim').scrollIntoView({block:'start'})
  }
  if (data.answer && state.pending===data.answer.id) {
    state.pending = null
    state.error = data.answer.error
    if (data.answer.kind==='match') {
      if (data.answer.matches) loadMatches(data.answer.matches,data.answer.lookup,data.answer.scenario)
      render()
      if (state.lookup) $('#review').scrollIntoView({block:'start'})
      return
    }
    if (data.answer.kind==='simulation') {
      state.run = data.answer.run
      state.outcome = data.answer.outcome
      if (!state.run?.agent && state.policy==='agent') state.policy='manual'
    } else {
      state.ranked = data.answer.ranked
      state.explanation = data.answer.explanation
      state.fallback = data.answer.fallback
    }
    render()
    if (state.page==='sim' && state.moves.length) {
      const trace = $('.trace')
      if (trace.getBoundingClientRect().top < 0) trace.scrollIntoView({block:'start'})
    }
  } else if (!root.children.length) render()
}
