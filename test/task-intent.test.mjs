import test from 'node:test';import assert from 'node:assert/strict';import {isTaskRequest} from '../lib/task-intent.mjs';
test('clear project corrections and explicit delegation are routed, while ordinary chat and questions are not',()=>{const projects=[{name:'记账工具'}];for(const text of ['纠正刚才那个页面，把标题换成中文','请继续这个项目','帮我修改记账工具项目','交给后台生成一个文件'])assert.equal(isTaskRequest(text,projects),true,text);for(const text of ['我今天在做项目，很累','如何修改这个项目？','不要交给后台执行','这个项目可以怎么优化？','请修改一个外部项目'])assert.equal(isTaskRequest(text,projects),false,text);assert.equal(isTaskRequest('纠正刚才那个页面',[]),false);});

test('artifact requests are dispatched without requiring a pre-existing project',()=>{for(const text of ['帮我做一个PPT标题是什么是爱','请生成 Excel 表格','给我写一个Python脚本文件','制作一个报告文档'])assert.equal(isTaskRequest(text,[]),true,text);for(const text of ['如何做一个PPT','我今天做了一个PPT','不要让后台执行'])assert.equal(isTaskRequest(text,[]),false,text);});

test('negative scope constraints do not disable an affirmative artifact request',()=>{assert.equal(isTaskRequest('帮我生成一个文件 check.md。不要联网，不要修改其他文件。',[]),true);assert.equal(isTaskRequest('帮我写个文件，但不要交给后台',[]),false);});
