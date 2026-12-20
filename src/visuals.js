function Art(ctx,s,time,bass,high,bins){
  const TAU=Math.PI*2,sn=Math.sin,cs=Math.cos;
  const p=bass*s.pulse,f=high*s.pulse,n=s.density,t=time*s.speed,h=s.hue;
  const color=(a=0,l=60,alpha=1)=>'hsla('+((h+a+720)%360)+',92%,'+l+'%,'+alpha+')';
  const line=(x,y,u,v)=>{ctx.moveTo(x,y);ctx.lineTo(u,v)};
  const ring=(x,y,r)=>{ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.stroke()};
  const rnd=i=>{let r=sn(i*349.83+4.51)*5183.17;return r-Math.floor(r)};
  const spec=i=>bins?.length?bins[Math.min(bins.length-1,Math.floor(i*i*260))]/255:.36+.22*sn(17*i+t)+.12*sn(51*i+t*2);
  const w=ctx.canvas.width;
  ctx.save();ctx.setTransform(w/960,0,0,ctx.canvas.height/540,0,0);
  ctx.fillStyle='#020309';ctx.fillRect(0,0,960,540);ctx.translate(480,270);
  const fog=ctx.createRadialGradient(0,0,5,0,0,550);
  fog.addColorStop(0,color(-15,23,.45+p*.25));fog.addColorStop(.6,color(15,12,.26));fog.addColorStop(1,'transparent');
  ctx.fillStyle=fog;ctx.fillRect(-480,-270,960,540);
  ctx.globalCompositeOperation='lighter';ctx.lineJoin='round';
  if(s.kind===0){
    const sides=8;
    for(let i=0;i<34;i++){
      const u=(i+((t*.05)% (1/34))*34)/34,z=u*u;
      const r=4+z*(675+80*p);
      const x=105*sn(.74*t-2.1*u)*(1-u),y=65*cs(.66*t-2.8*u)*(1-u);
      ctx.save();ctx.translate(x,y);ctx.rotate(.23*t+1.9*z+.2*sn(.3*t+u*6));
      ctx.strokeStyle=color(104*u,u*36+47,.22+.72*u);ctx.lineWidth=.8+z*3.2*(1+p);
      ctx.beginPath();
      for(let j=0;j<sides;j++){
        let a=j*TAU/sides,b=a+TAU/sides;
        line(r*cs(a),r*sn(a),r*cs(b),r*sn(b));
        if((j+i)%3===0)line(r*cs(a),r*sn(a),r*1.13*cs(a+.06),r*1.13*sn(a+.06));
      }
      ctx.stroke();
      const mark=Math.floor(i/5)*TAU/sides;
      ctx.strokeStyle=color(-25+u*60,75,.3+u*.5);
      ctx.lineWidth=1.1+z*4.4;
      for(const angle of [mark,mark+Math.PI]){
        const a=angle,b=a+TAU/sides;
        ctx.beginPath();line(r*cs(a),r*sn(a),r*(.70*cs(a)+.3*cs(b)),r*(.70*sn(a)+.3*sn(b)));ctx.stroke();
      }
      ctx.restore();
    }
    for(let i=0;i<n*3;i++){
      let a=TAU*rnd(i)+t*.05,u=(rnd(i+500)+t*.29)%1,r=25+u*u*560;
      ctx.strokeStyle=color(i%60,70,u*.82);ctx.lineWidth=.6+u;
      ctx.beginPath();line(cs(a)*r,sn(a)*r,cs(a)*(r+u*26),sn(a)*(r+u*26));ctx.stroke();
    }
  }else if(s.kind===1){
    ctx.rotate(.12*sn(t*.2));ctx.scale(1,.51);
    for(let i=0;i<52;i++){
      const u=(i/52+t*.105)%1,r=5+u*700;
      ctx.strokeStyle=color(62*sn(u*5),56,.2+.64*(1-u));ctx.lineWidth=.8+2.5*(1+sn(u*12+t*3))**2*(1-u);
      ctx.beginPath();
      for(let j=0;j<=150;j++){
        let a=TAU*j/150,d=r+(10+p*24)*sn(5*a+6*u-t)*cs(3*a+11*u+t)+9*sn(9*a-2*t);
        ctx.lineTo(d*cs(a)+80*cs(t+3*u),d*sn(a)+62*sn(u*6+.8*t));
      }ctx.closePath();ctx.stroke();
    }
  }else if(s.kind===2){
    for(let i=0;i<50;i++){
      let v=i/49;ctx.beginPath();
      for(let x=-500;x<=502;x+=6){
        let y=sn(x*.006+v*3+t*.75)*128+sn(.011*x+t*1.7-v*3)*46*(1+p)+85*(v-.5)+cs(.013*x-.9*t)*24;
        ctx.lineTo(x,y);
      }
      ctx.strokeStyle=color(110*v-38,55+16*sn(7*v),.18+.4*v);ctx.lineWidth=.7+1.6*cs(4*v)**4;ctx.stroke();
    }
    for(let i=0;i<n*4;i++){
      const x=(rnd(i)*980+40*t)%980-490,y=sn(.006*x+t*.75+1.4)*128+(rnd(i+203)-.5)*340;
      ctx.fillStyle=color(rnd(i+101)*75,72,rnd(i+78));ctx.fillRect(x,y,1+3*f,1+3*f);
    }
  }else if(s.kind===3){
    ctx.translate(0,-66);
    const g=ctx.createLinearGradient(0,-146,0,15);
    g.addColorStop(0,color(63,80));g.addColorStop(1,color(0,47,.1));ctx.fillStyle=g;
    ctx.save();ctx.beginPath();ctx.arc(0,-50,94+12*p,0,TAU);ctx.clip();
    for(let y=-165;y<55;y+=7)ctx.fillRect(-120,y,240,6-(y+165)*.021);
    ctx.restore();
    ctx.globalCompositeOperation='source-over';
    for(let i=0;i<38;i++){
      const u=(i+(t*4)%1)/38,z=u*u;
      ctx.beginPath();
      for(let j=-50;j<=50;j++){
        let x=j*11,y=z*383+(47+42*p)*(.4+Math.abs(x/360))*(.72*sn(x*.012+t+6*u)+.31*cs(x*.025-2*t+u*15)+.19*sn(.058*x-t+8*u));
        ctx.lineTo(x,y);
      }
      ctx.strokeStyle=color(-40*u,65,.44+.45*u);ctx.lineWidth=1+1.7*u;ctx.stroke();
      ctx.lineTo(555,490);ctx.lineTo(-555,490);ctx.fillStyle=color(-22,5+.07*i);ctx.fill();
    }
  }else if(s.kind===4){
    ctx.rotate(t*.045);
    for(let i=0;i<n*16;i++){
      let u=(rnd(i)+t*.068)%1,a=rnd(4001+i)*TAU+.8*u,r=15+u*u*564,b=r+u*u*(11+60*p)*rnd(i+38);
      ctx.strokeStyle=color(65*rnd(i+657),68+23*rnd(i+99),.1+.8*u);ctx.lineWidth=1+u*u*3.4*rnd(i+71);
      ctx.beginPath();line(cs(a)*r,sn(a)*r,cs(a)*b,sn(a)*b);ctx.stroke();
    }
  }else if(s.kind===5){
    const R=128+32*p;
    for(let i=0;i<18;i++){
      ctx.strokeStyle=color(i*3,57,.043);ctx.lineWidth=1+i*2.5;ring(0,0,R);
    }
    ctx.rotate(.13*t);
    const m=n*5;
    for(let i=0;i<m;i++){
      let a=i/m*TAU,l=spec(Math.abs(i/m*2-1)),len=7+l*(56+62*p)+14*sn(6*a+t);
      ctx.strokeStyle=color(57*cs(a+t*.7),53+26*l,.85);ctx.lineWidth=1+f*1.8;
      ctx.beginPath();line(R*cs(a),R*sn(a),(R+len)*cs(a),(R+len)*sn(a));ctx.stroke();
    }
    ctx.strokeStyle=color(0,89);ctx.lineWidth=2;ring(0,0,R);
    ctx.strokeStyle=color(65,69,.6);ctx.lineWidth=1;ring(0,0,R-13);
    ctx.setLineDash([2,11]);ring(0,0,R+101);
    ctx.globalCompositeOperation='source-over';ctx.fillStyle='#02050a';ctx.beginPath();ctx.arc(0,0,R-15,0,TAU);ctx.fill();
  }else if(s.kind===6){
    const m=n*2,dx=960/m;
    for(let i=0;i<m;i++){
      const x=i*dx-480,hg=20+spec(Math.abs(i/m*2-1))*178+33*(1+sn(i*.54+2*t))+p*34;
      ctx.fillStyle=color(45*sn(i*.17+t),41,.33);ctx.fillRect(x,130-hg,dx-1,hg);
      for(let k=0;k<hg;k+=7){
        const z=rnd(i*45+k+Math.floor(t*3));
        if(z>.53){
          ctx.fillStyle=color(z*66,50+27*z,.8);ctx.fillRect(x,130-k,dx-2,2);
          ctx.fillStyle=color(35,54,.55*(1-k/320));ctx.fillRect(x+sn(k*.2+t*4)*6,135+k*.65,dx-2,1);
        }
      }
    }
    for(let i=0;i<18;i++){
      let x=rnd(i+Math.floor(t*6))*960-480,y=rnd(i+20)*385-180;
      ctx.fillStyle=color(90,64,.28);ctx.fillRect(x,y,20+190*f,1+4*p);
    }
  }else{
    for(let j=0;j<20;j++){
      ctx.beginPath();
      for(let i=0;i<=260;i++){
        const u=i/260,x=u*960-480,a=sn(Math.PI*u),v=spec(Math.abs(u*2-1));
        const y=(j-10)*7+(a**2)*(55+95*v+44*p)*sn(27*u+t*3+.22*j)*cs(u*8-t*.55+j*.03);
        ctx.lineTo(x,y);
      }
      ctx.lineWidth=1+2*(j===10);ctx.strokeStyle=color(j*4,68,j===10?.96:.37);ctx.stroke();
    }
  }
  ctx.restore();
}