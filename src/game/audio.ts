import type { GameEvent, Simulation } from './simulation';

/** Small native synth: no network audio, and nothing plays before a user gesture. */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engine: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private siren: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  muted = false;

  async init() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.35;
      this.master.connect(this.ctx.destination);
      this.engine = this.ctx.createOscillator();
      this.engine.type = 'sawtooth';
      this.engine.frequency.value = 45;
      const filter = this.ctx.createBiquadFilter();filter.type = 'lowpass';filter.frequency.value = 170;
      this.engineGain = this.ctx.createGain();this.engineGain.gain.value = 0;
      this.engine.connect(filter);filter.connect(this.engineGain);this.engineGain.connect(this.master);this.engine.start();
      this.siren = this.ctx.createOscillator();this.siren.type='sine';this.siren.frequency.value=600;
      this.sirenGain=this.ctx.createGain();this.sirenGain.gain.value=0;
      this.siren.connect(this.sirenGain);this.sirenGain.connect(this.master);this.siren.start();
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
  }

  setMuted(muted: boolean) { this.muted=muted; if(this.ctx&&this.master)this.master.gain.setTargetAtTime(muted?0:0.35,this.ctx.currentTime,0.03); }

  update(sim: Simulation) {
    if(!this.ctx||!this.engine||!this.engineGain||!this.siren||!this.sirenGain)return;
    const now=this.ctx.currentTime;
    const active=sim.phase==='playing';
    const speed=Math.hypot(sim.player.vx,sim.player.vz);
    this.engine.frequency.setTargetAtTime(42+speed*3+(sim.boosting?30:0),now,0.1);
    this.engineGain.gain.setTargetAtTime(active?0.045+speed*0.001:0,now,0.1);
    let nearest=100;
    for(const e of sim.enemies)nearest=Math.min(nearest,Math.hypot(e.x-sim.player.x,e.z-sim.player.z));
    this.siren.frequency.setTargetAtTime(570+Math.sin(sim.time*4)*180,now,0.06);
    this.sirenGain.gain.setTargetAtTime(active?Math.max(0,1-nearest/50)*0.022:0,now,0.1);
  }

  private tone(frequency:number,end:number,duration:number,type:OscillatorType='sine',gain=0.15,delay=0){
    if(!this.ctx||!this.master)return;
    const now=this.ctx.currentTime+delay;
    const osc=this.ctx.createOscillator(),amp=this.ctx.createGain();
    osc.type=type;osc.frequency.setValueAtTime(frequency,now);osc.frequency.exponentialRampToValueAtTime(Math.max(1,end),now+duration);
    amp.gain.setValueAtTime(gain,now);amp.gain.exponentialRampToValueAtTime(0.001,now+duration);
    osc.connect(amp);amp.connect(this.master);osc.start(now);osc.stop(now+duration+0.01);
    osc.onended=()=>{osc.disconnect();amp.disconnect();};
  }

  private noise(duration:number,gain:number,cutoff:number){
    if(!this.ctx||!this.master)return;
    const ctx=this.ctx,now=ctx.currentTime;
    const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate);
    const data=buffer.getChannelData(0);
    // A repeatable sound buffer avoids a random-number dependency in the game loop.
    let seed=173;
    for(let i=0;i<data.length;i++){seed=(seed*16807)%2147483647;data[i]=(seed/2147483647*2-1)*(1-i/data.length);}
    const source=ctx.createBufferSource();source.buffer=buffer;
    const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=cutoff;
    const amp=ctx.createGain();amp.gain.setValueAtTime(gain,now);amp.gain.exponentialRampToValueAtTime(0.001,now+duration);
    source.connect(filter);filter.connect(amp);amp.connect(this.master);source.start();
    source.onended=()=>{source.disconnect();filter.disconnect();amp.disconnect();};
  }

  event(event:GameEvent){
    if(this.muted||!this.ctx)return;
    if(event.type==='shot'){this.noise(0.07,0.28,4200);this.tone(160,45,0.08,'square',0.12);}
    if(event.type==='hit')this.tone(650,120,0.06,'triangle',0.08);
    if(event.type==='collision'){this.noise(0.15,0.4,1400);this.tone(85,28,0.16,'triangle',0.2);}
    if(event.type==='explode'||event.type==='gameover'){this.noise(0.55,0.65,1100);this.tone(100,22,0.5,'sawtooth',0.15);}
    if(event.type==='pickup'){this.tone(620,830,0.12,'sine',0.18);this.tone(930,1200,0.18,'sine',0.14,0.1);}
    if(event.type==='wave'){for(let i=0;i<3;i++)this.tone([330,440,660][i],[330,440,660][i],0.16,'triangle',0.12,i*0.12);}
    if(event.type==='empty')this.tone(130,100,0.07,'square',0.1);
    if(event.type==='bossWarning'){this.tone(130,65,0.35,'sawtooth',0.12);this.tone(130,65,0.35,'sawtooth',0.12,0.45);}
    if(event.type==='bossDefeated'){this.noise(0.8,0.65,900);for(let i=0;i<4;i++)this.tone([330,440,550,880][i],[330,440,550,880][i],0.3,'triangle',0.12,i*0.15);}
  }
}
