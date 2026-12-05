export function createAgentUI({getState,api,toast,compose,showTasks}){
 const $=id=>document.getElementById(id);let selected='auto',reference='',taskMode=false,filter='',previewTimer,previewSequence=0,restoreBusy=false;
 const active=status=>['running','queued','cancelling'].includes(status),label={queued:'等待执行',running:'正在处理',cancelling:'正在停止',completed:'已完成',failed:'未完成',cancelled:'已取消',interrupted:'已中断'},when=at=>new Date(at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
 function options(){return{projectId:!['auto','new'].includes(selected)?selected:undefined,newProject:selected==='new',parentJobId:reference||undefined};}
 function fillSelect(select,first,value,includeArchived=false){const entries=[...first,...(getState().projects||[]).filter(p=>includeArchived||!p.archived).map(p=>[p.id,(p.archived?'[归档] ':'')+p.name])];if(JSON.stringify([...select.options].map(o=>[o.value,o.textContent]))!==JSON.stringify(entries))select.replaceChildren(...entries.map(([id,name])=>new Option(name,id)));if(entries.some(([id])=>id===value))select.value=value;}

 function sync(){const s=getState();if(!s)return;$('agent-connection-card').hidden=s.harness.status==='connected'||(!window.qibanDesktop&&s.harness.installed);$('agent-connection-detail').textContent=s.harness.detail||'MOSS 语音可单独使用，文字聊天和复杂任务需要连接 Agent。';document.querySelector('.dsh-badge small').textContent=s.harness.status==='connected'?'桌面已连接':s.harness.installed?'已检测到 DSH':'尚未安装';document.querySelector('.dsh-badge').dataset.available=!!s.harness.installed;fillSelect($('task-project'),[['auto','自动识别项目'],['new','＋ 独立新项目']],selected);selected=$('task-project').value;fillSelect($('project-filter'),[['','全部项目']],filter,true);filter=$('project-filter').value;
  const project=(s.projects||[]).find(p=>p.id===(filter||s.activeProjectId));$('project-settings').disabled=!project;$('project-summary').textContent=project?`${project.name} · ${project.revision} 个版本${project.activeCount?' · '+project.activeCount+' 项处理中':''}`:'任务会保存为项目，后续可以在原文件上继续修改。';
  $('project-list').replaceChildren();for(const p of (s.projects||[]).filter(p=>!p.archived).slice(0,5)){const b=document.createElement('button');b.className='project-chip';b.classList.toggle('selected',filter===p.id);b.textContent=p.name;b.title=`${p.revision} 个历史版本`;b.onclick=()=>{filter=p.id;api('projects/select',{id:p.id}).catch(e=>toast(e.message));render();};$('project-list').append(b);}
 }
 async function preview(){clearTimeout(previewTimer);const text=$('input').value.trim(),sequence=++previewSequence;if(!taskMode)return;if(!text){$('routing-hint').textContent=reference?'继续这轮任务所在的项目，先写下想纠正的地方。':'描述目标后，会在这里显示将要使用的项目。';$('routing-choices').replaceChildren();return;}
  try{const result=await api('tasks/preview',{text,...options()});if(sequence!==previewSequence)return;$('routing-hint').textContent=(result.action==='continue'?`继续「${result.projectName}」` :result.action==='new'?`新建「${result.projectName}」`:'需要选择项目')+' · '+result.reason+(result.agentName?' · 执行：'+result.agentName:'');$('routing-hint').classList.toggle('attention',result.action==='choose');$('routing-choices').replaceChildren();for(const candidate of result.candidates||[]){const b=document.createElement('button');b.type='button';b.textContent=candidate.name;b.onclick=()=>setContext(candidate.id);$('routing-choices').append(b);}}
  catch(error){if(sequence===previewSequence)$('routing-hint').textContent=error.message;}
 }
 function setContext(id='auto',jobId=''){selected=id;reference=jobId;sync();preview();}
 $('agent-connect').onclick=()=>window.dispatchEvent(new CustomEvent('qiban:open-agent-settings'));$('agent-recheck').onclick=async()=>{try{getState().harness=await api('agent/check');render();toast(getState().harness.detail);}catch(e){toast(e.message);}};
 $('workspace-toggle').onclick=()=>{const expanded=document.body.classList.toggle('agent-expanded');$('workspace-toggle').setAttribute('aria-pressed',expanded);$('workspace-toggle').textContent=expanded?'↙':'↗';$('workspace-toggle').title=expanded?'收起工作台':'展开工作台';requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));};
 $('task-project').onchange=()=>{selected=$('task-project').value;reference='';preview();};$('input').addEventListener('input',()=>{clearTimeout(previewTimer);previewTimer=setTimeout(preview,350);});
 $('project-filter').onchange=()=>{filter=$('project-filter').value;if(filter)api('projects/select',{id:filter}).catch(e=>toast(e.message));render();};
 function continueJob(job){if((getState().projects||[]).find(p=>p.id===job.projectId)?.archived)return toast('请先在项目设置中重新启用这个项目');compose(true);setContext(job.projectId,job.id);$('input').placeholder='想纠正或补充哪里？会接着这个项目的现有文件修改。';$('input').focus();}
 // The card face answers "what state is it in and what do I do next"; the
 // timeline, result text, file changes and secondary actions sit under one
 // collapsed "详细进度" section.
 function nextStep(job){
  const desktop=!!window.qibanDesktop&&!!job.dshSessionId;
  if(job.status==='running')return desktop?'DSH 正在处理，可在 DSH 桌面端看实时进度，也可以停止。':'DSH 正在处理，完成后会通知你。';
  if(job.status==='queued')return '同一项目的上一轮结束后自动开始，不想等可以取消。';
  if(job.status==='cancelling')return '正在等待 DSH 确认停止，已生成的文件会保留。';
  if(job.status==='completed')return '已完成。查看结果，或在这个项目里接着修改。';
  if(job.status==='cancelled')return '已停止。可以在原项目里重试，或补充要求后继续。';
  const reason=job.result||job.detail||'没有完成。';return /重试/.test(reason)?reason:reason+' 可以点「在原项目重试」，或到 DSH 桌面端查看原因。';
 }
 function card(job,state,jobs,opened){
  const card=document.createElement('article');card.className='job';card.dataset.jobId=job.id;card.dataset.status=job.status;
  const top=document.createElement('div');top.className='job-top';const status=document.createElement('span');status.className='job-status '+job.status;status.textContent=label[job.status]||job.status;
  const project=document.createElement('span');project.className='job-project';project.textContent=((state.projects||[]).find(p=>p.id===job.projectId)?.name||job.projectName||'早期任务')+(job.revision?` · 第 ${job.revision} 版`:'');
  const date=document.createElement('time');date.textContent=active(job.status)&&job.elapsedSeconds?`已运行 ${job.elapsedSeconds} 秒`:when(job.at);top.append(status,project,date);
  const heading=document.createElement('h4');heading.textContent=job.objective;
  const next=document.createElement('p');next.className='job-next';next.textContent=nextStep(job);
  card.append(top,heading,next);
  if(job.status==='completed'&&job.result){const preview=document.createElement('p');preview.className='job-preview';preview.textContent=job.result.replace(/\s+/g,' ').slice(0,90)+(job.result.length>90?'…':'');card.append(preview);}
  const actions=document.createElement('div');actions.className='job-actions';
  const button=(text,callback,primary=false,parent=actions)=>{const b=document.createElement('button');b.type='button';b.className=primary?'job-primary':'text-button';b.textContent=text;b.onclick=callback;parent.append(b);return b;};
  const openDsh=async()=>{try{await window.qibanDesktop.openDsh();toast('已打开 DSH。在左侧找到「栖伴 · '+(job.projectName||'文字聊天')+'」。');}catch(error){toast(error.message);}};
  const retry=()=>api('tasks',{text:job.objective,projectId:job.projectId,requestId:crypto.randomUUID()}).then(j=>toast(j.status==='queued'?'已加入等待队列':'已在原项目重试')).catch(e=>{toast(e.message);if(e.code==='AGENT_UNAVAILABLE')window.dispatchEvent(new CustomEvent('qiban:open-agent-settings'));});
  const canDsh=job.dshSessionId&&window.qibanDesktop;
  if(job.status==='running'){if(canDsh)button('在 DSH 查看进度',openDsh,true);const stop=button('停止',()=>api('cancel',{id:job.id}).catch(e=>toast(e.message)),!canDsh);stop.classList.add('job-stop');}
  else if(job.status==='queued')button('取消等待',()=>api('cancel',{id:job.id}).catch(e=>toast(e.message)));
  else if(job.status==='cancelling'){const b=button('正在停止…',()=>{});b.disabled=true;}
  else if(job.status==='completed'){if(job.projectId)button('继续修改',()=>continueJob(job),true);if(canDsh)button('在 DSH 查看',openDsh);}
  else{if(job.projectId)button('在原项目重试',retry,true);if(canDsh)button('在 DSH 查看',openDsh);}
  card.append(actions);
  const more=document.createElement('details');more.className='job-more';const summary=document.createElement('summary');
  const counts=type=>(job.changes||[]).filter(c=>c.type===type).length;
  summary.textContent='详细进度'+(job.timeline?.length?` · ${job.timeline.length} 条动态`:'')+(job.files?.length?` · ${job.files.length} 个文件`:'');more.append(summary);
  const inner=document.createElement('div');inner.className='job-more-body';more.append(inner);
  if(job.detail&&job.status!=='failed'){const detail=document.createElement('p');detail.className='job-detail';detail.textContent=job.detail;inner.append(detail);}
  if(job.routingReason){const route=document.createElement('small');route.className='job-routing';route.textContent=(job.agentName?job.agentName+' · ':'')+job.routingReason;inner.append(route);}
  if(job.timeline?.length){const timeline=document.createElement('div');timeline.className='timeline';for(const event of job.timeline.slice(-10)){const row=document.createElement('div');row.className='timeline-row';const at=document.createElement('time');at.textContent=when(event.at);const text=document.createElement('span');text.textContent=event.text;row.append(at,text);timeline.append(row);}inner.append(timeline);}
  if(job.result&&job.status==='completed'){const text=document.createElement('pre');text.className='job-result';text.textContent=job.result;inner.append(text);}
  if(job.changes?.length){const changes=document.createElement('div');changes.className='change-summary';changes.textContent=`文件变化：新增 ${counts('created')} · 修改 ${counts('modified')} · 删除 ${counts('deleted')}`;inner.append(changes);}else if(job.snapshotComplete){const none=document.createElement('div');none.className='change-summary';none.textContent='已保存项目快照 · 此轮没有文件变化';inner.append(none);}
  if(job.files?.length){const files=document.createElement('div');files.className='job-files';for(const f of job.files){const link=document.createElement('a');link.textContent='↓ '+f.name;link.href=`/download/${job.id}/${f.name.split('/').map(encodeURIComponent).join('/')}?token=${state.token}`;link.download=f.name.split('/').pop();files.append(link);}inner.append(files);}
  if(job.snapshotNote&&!job.snapshotComplete){const note=document.createElement('p');note.className='snapshot-note';note.textContent=job.snapshotNote;inner.append(note);}
  const extra=document.createElement('div');extra.className='job-actions secondary';
  if(job.projectId&&job.status!=='completed')button(active(job.status)?'补充下一轮':'继续 / 纠正',()=>continueJob(job),false,extra);
  if(job.changes?.length||job.snapshotComplete)button(job.changes?.length?'查看修改':'查看版本',()=>openChanges(job),false,extra);
  if(job.result)button('复制结果',()=>navigator.clipboard.writeText(job.result).then(()=>toast('结果已复制')).catch(()=>toast('复制失败')),false,extra);
  if(extra.children.length)inner.append(extra);
  if(opened.has(job.id+'|'+more.className))more.open=true;
  card.append(more);return card;
 }
 function render(){const state=getState();if(!state)return;sync();const scroll=$('tasks-panel').scrollTop,opened=new Set([...$('jobs').querySelectorAll('details[open]')].map(d=>d.closest('[data-job-id]').dataset.jobId+'|'+d.className));$('jobs').replaceChildren();const jobs=state.jobs.filter(j=>j.kind!=='chat'&&(!filter||j.projectId===filter));$('task-count').textContent=state.jobs.filter(j=>j.kind!=='chat'&&active(j.status)).length||state.jobs.filter(j=>j.kind!=='chat').length;$('task-dot').hidden=!state.jobs.some(j=>active(j.status));$('typing').hidden=!state.jobs.some(j=>j.kind==='chat'&&active(j.status));document.body.classList.toggle('has-jobs',state.jobs.some(j=>j.kind!=='chat'));
  if(!jobs.length){const empty=document.createElement('div');empty.className='empty-state';empty.textContent=filter?'这个项目还没有任务记录。':'还没有项目。把一件事交给室友，之后可以接着改。';$('jobs').append(empty);}
  for(const job of jobs)$('jobs').append(card(job,state,jobs,opened));
  $('tasks-panel').scrollTop=scroll;
 }
 let currentDiffJob,diffSequence=0;
 async function showDiff(){if(!$('diff-file').value){$('diff-before').textContent=$('diff-after').textContent='这一版没有可展示的项目文件。';$('diff-status').textContent='空项目快照';return;}const sequence=++diffSequence;$('diff-before').textContent=$('diff-after').textContent='读取中…';try{const d=await api('tasks/file-diff',{jobId:currentDiffJob.id,name:$('diff-file').value});if(sequence!==diffSequence)return;$('diff-before').textContent=d.before===null?'此文件较大或为二进制，不能展示文本对比。':d.before||'（此版本不存在或文件为空）';$('diff-after').textContent=d.after===null?'此文件较大或为二进制，不能展示文本对比。':d.after||'（此版本不存在或文件为空）';$('diff-status').textContent={created:'新增文件',modified:'修改文件',deleted:'删除文件',unchanged:'未改动文件'}[d.type]+` · ${d.beforeSize} → ${d.afterSize} 字节`;}catch(e){$('diff-status').textContent=e.message;}}
 function openChanges(job){currentDiffJob=job;$('changes-title').textContent=`${job.projectName} · 第 ${job.revision} 版`;const project=(getState().projects||[]).find(p=>p.id===job.projectId);$('restore-version').disabled=!job.snapshotComplete||!!project?.activeCount||project?.headJobId===job.id;$('restore-version').textContent=project?.headJobId===job.id?'这是项目当前版本':'恢复到此版本';$('diff-file').replaceChildren(...(job.changes?.length?job.changes:job.files||[]).map(c=>new Option(c.name,c.name)));$('changes-dialog').showModal();showDiff();}
 $('diff-file').onchange=showDiff;$('changes-close').onclick=()=>$('changes-dialog').close();$('restore-version').onclick=async()=>{if(restoreBusy||!confirm('恢复该版本的项目文件？当前文件会先保存快照，之后仍可恢复回来。'))return;restoreBusy=true;$('restore-version').disabled=true;try{await api('projects/restore',{jobId:currentDiffJob.id});toast('项目文件已恢复，当前内容也保留了快照');$('changes-dialog').close();}catch(e){toast(e.message);}finally{restoreBusy=false;}};
 let editingProject;
 $('project-settings').onclick=()=>{editingProject=(getState().projects||[]).find(p=>p.id===(filter||getState().activeProjectId));if(!editingProject)return;$('project-archive').textContent=editingProject.archived?'重新启用项目':'归档项目';$('project-name').value=editingProject.name;$('project-brief').value=editingProject.brief||'';$('project-path').textContent=editingProject.workspace;$('project-dialog').showModal();};
 $('project-close').onclick=()=>$('project-dialog').close();$('project-form').onsubmit=async e=>{e.preventDefault();try{await api('projects/update',{id:editingProject.id,name:$('project-name').value,brief:$('project-brief').value});toast('项目名称和长期要求已保存');$('project-dialog').close();}catch(error){toast(error.message);}};
 $('project-open-folder').onclick=()=>window.qibanDesktop?.projectFolder?window.qibanDesktop.projectFolder(editingProject.id):navigator.clipboard.writeText(editingProject.workspace).then(()=>toast('项目目录已复制'));
 $('project-archive').onclick=async()=>{try{await api('projects/update',{id:editingProject.id,archived:!editingProject.archived});if(selected===editingProject.id){selected='auto';reference='';}filter='';$('project-dialog').close();render();toast(editingProject.archived?'项目已重新启用':'项目已归档，历史文件仍保留');}catch(e){toast(e.message);}};
 return{render,mode(value){taskMode=value;$('task-routing').hidden=!value;if(value){sync();preview();}},submission(){return{...options(),requestId:crypto.randomUUID()};},submitted(job){setContext(job.projectId);if(job.projectId)filter=job.projectId;toast(job.reused?'这项任务已在处理中，已定位到原任务':job.status==='queued'?'已排队，会在当前项目的前一轮结束后继续':'已开始处理，文件和结果会保存在这个项目');},setContext};
}
