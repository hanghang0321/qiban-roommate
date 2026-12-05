export function taskTransition(job,previous){
 if(previous?.status===job.status)return null;
 const name=`项目「${job.projectName||'当前项目'}」的任务“${job.objective}”`;
 if(job.status==='queued')return{status:'in_progress',content:`${name}已加入队列，等待前序任务结束后执行。`};
 if(job.status==='running')return{status:'in_progress',content:`${name}已开始由 DSH 执行。`};
 if(job.status==='cancelling')return{status:'in_progress',content:`${name}正在停止，尚未结束。`};
 if(['completed','failed','cancelled','interrupted'].includes(job.status))return{status:['failed','interrupted'].includes(job.status)?'failed':'completed',content:`${name}${job.status==='cancelled'?'已被用户取消':`的真实结果：${job.result||job.detail||'暂无文字结果'}`}`};
 return null;
}
