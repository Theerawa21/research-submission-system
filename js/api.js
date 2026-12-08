import { CONFIG } from '../config.js?v=20261208-2';
import { isServiceMessage, isGoogleServiceOrigin } from './security.js';

export class ResearchApi {
  constructor() { this.channel=crypto.randomUUID(); this.pending=new Map(); this.bound={channel:this.channel,source:null,origin:null}; this.ready=null; this.token=''; this.onMessage=this.onMessage.bind(this); window.addEventListener('message',this.onMessage); }
  connect() {
    if(this.ready) return this.ready;
    if(!CONFIG.serviceUrl) return Promise.reject(new Error('ยังไม่พร้อมรับงาน: ผู้ดูแลต้องเชื่อมต่อบริการก่อน'));
    const url=new URL(CONFIG.serviceUrl);
    if(url.origin!=='https://script.google.com' || !/^\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/.test(url.pathname)) return Promise.reject(new Error('ตั้งค่าลิงก์บริการไม่ถูกต้อง'));
    this.ready=new Promise((resolve,reject)=>{
      this.resolveReady=resolve;
      this.readyTimer=setTimeout(()=>{this.ready=null; this.frame?.remove(); this.frame=null;this.resolveReady=null;reject(new Error('เชื่อมต่อบริการไม่ได้ กรุณาลองใหม่หรือติดต่อผู้ดูแล'));},30000);
      this.frame=document.createElement('iframe'); this.frame.title='บริการรับงานวิจัย'; this.frame.hidden=true;
      this.frame.referrerPolicy='no-referrer'; url.searchParams.set('channel',this.channel); this.frame.src=url.href; document.body.append(this.frame);
    }); return this.ready;
  }
  onMessage(event) {
    const message=event.data;
    if(!message || message.channel!==this.channel || !isGoogleServiceOrigin(event.origin)) return;
    if(message.kind==='ready' && !this.bound.source && this.frame && event.source!==window) {
      this.bound.source=event.source; this.bound.origin=event.origin; clearTimeout(this.readyTimer); this.resolveReady?.(); return;
    }
    if(!isServiceMessage(event,this.bound) || message.kind!=='response') return;
    const pending=this.pending.get(message.id); if(!pending) return; clearTimeout(pending.timer); this.pending.delete(message.id);
    if(message.result?.ok) pending.resolve(message.result.data); else pending.reject(new Error(message.result?.error || 'บริการตอบกลับไม่ถูกต้อง'));
  }
  async call(action,data={}) {
    await this.connect();
    return new Promise((resolve,reject)=>{
      const id=crypto.randomUUID(); const timer=setTimeout(()=>{ this.pending.delete(id); reject(new Error('ยังไม่ได้รับคำยืนยันจากเซิร์ฟเวอร์ กรุณาลองคำขอเดิมอีกครั้ง')); },CONFIG.requestTimeoutMs);
      this.pending.set(id,{resolve,reject,timer}); this.bound.source.postMessage({kind:'request',channel:this.channel,id,request:{action,data,token:this.token}},this.bound.origin);
    });
  }
}

