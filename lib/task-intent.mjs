export function isTaskRequest(text,projects=[]){
 const value=String(text||'').trim();if(/^(?:怎么|如何|为什么|我在|我正在|我今天)/.test(value)||/(?:不要|不用|不需要|别).{0,8}(?:后台|agent|dsh|执行任务)/i.test(value))return false;
 if(/^(?:请|麻烦|帮我|请你|能不能|可以|把|将|让|交给|调用|用|生成|创建|做|写)/.test(value)&&/(?:交给|调用|让|用).{0,6}(?:后台|agent|dsh|智能体)/i.test(value))return true;
 if(/^(?:请|帮我|麻烦|请你|能不能|可以|给我|做|制作|生成|创建|写|导出|把|将)/.test(value)&&/(?:做|制作|生成|创建|写|导出|保存|转换|转成|转为)/.test(value)&&/(?:pptx?|演示文稿|幻灯片|文档|文件|表格|报告|pdf|word|excel|xlsx?|网页|网站|程序|脚本|代码|markdown|\.txt|\.md)/i.test(value))return true;
 const hasProjects=Array.isArray(projects)?projects.length>0:!!projects;const reference=/(?:刚才|上次|之前|原来|这个|当前|同一个)/.test(value)||(Array.isArray(projects)&&projects.some(p=>String(p.name||p).length>=3&&value.includes(p.name||p)));
 return hasProjects&&reference&&/^(?:请|麻烦|帮我|请你|能不能|可以|把|将|继续|接着|修复|纠正|更正|修改|优化|更新|补上|给|在)/.test(value)&&/(?:项目|刚才|上次|之前|原来|这个)/.test(value)&&/(?:修复|纠正|更正|修改|优化|更新|继续|新增|加上|删除|补上|调整|改成|换成|改一下)/.test(value);
}
