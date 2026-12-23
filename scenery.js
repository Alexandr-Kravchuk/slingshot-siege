// Усі відстані пейзажу відлічуються від поверхні землі.
const SlingScenery = (() => {
  const themes = [
    ['#2398ec','#72d9ff','#fff5bb','#78bbda','#409caa','#227e76','#9cd84b','#469637'],
    ['#586dda','#ffaca2','#fff4ac','#b48bac','#97719a','#595583','#f7b347','#c45c34'],
    ['#394b96','#ed707b','#ffce74','#ab6179','#834668','#4b395e','#dc803c','#914340'],
    ['#192661','#6054b2','#f994a5','#795a99','#494481','#292e63','#7c85bc','#48588a'],
    ['#2958a3','#7dc0f2','#fffadb','#99bada','#5684ad','#36547a','#f7ffff','#85b6dc'],
    ['#191931','#ad3948','#ffad54','#8c4654','#613551','#422d48','#a17b52','#584154'],
  ];
  const terrain = document.createElement('canvas');
  let key;
  const tau = Math.PI * 2;
  const noise = i => Math.abs(Math.sin(i * 83.71 + 234) * 317.3 % 1);

  function oval(c, color, x, y, w, h = w) {
    c.fillStyle = color;
    c.beginPath(); c.ellipse(x,y,w,h,0,0,tau); c.fill();
  }
  function poly(c, color, ...points) {
    c.fillStyle = color;
    c.beginPath();
    for (let i=0; i<points.length; i+=2) c.lineTo(points[i],points[i+1]);
    c.fill();
  }
  function fade(c, y, end, ...colors) {
    const g = c.createLinearGradient(0,y,0,end);
    colors.forEach((v,i) => g.addColorStop(i/(colors.length-1),v));
    return g;
  }
  function mountain(c,x,y,width,color) {
    c.save(); c.translate(x,y); c.scale(width/300,width/300);
    poly(c,color,-340,320,-118,109,-92,103,-13,5,0,0,65,56,89,95,120,110,360,320);
    poly(c,'#213d7d30',0,0,65,56,89,95,120,110,360,320,78,320,37,181,-10,119,15,70);
    poly(c,'#fffdf1',-118,109,-92,103,-13,5,0,0,65,56,89,95,120,110,59,86,36,95,5,58,-32,102,-35,77);
    poly(c,'#c7e4f3',0,0,65,56,89,95,120,110,59,86,36,95,5,58,27,66);
    poly(c,'#ffffff33',-214,234,-61,104,-113,185,-90,179,-176,264);
    c.restore();
  }
  function pine(c,x,y,h,color) {
    c.save(); c.translate(x,y); c.scale(h/100,h/100);
    c.fillStyle=color; c.fillRect(-4,-40,8,42);
    for(let i=0;i<3;i++){
      const r=16+i*6,b=-58+i*23;
      poly(c,color,0,b-42-i*5,-r,b,0,b-3,r,b);
      poly(c,'#05285424',0,b-42-i*5,0,b-3,r,b);
    }
    c.restore();
  }
  function landscape(c,w,bottom,p) {
    for(let i=-1;i<w/395+1;i++) mountain(c, i*395+60,-290-noise(i)*168,260+noise(i)*140,p[3]);
    c.fillStyle=fade(c,-340,0,'#ffffff00',p[2]+'cc'); c.fillRect(0,-340,w,340);
    for(let j=0;j<2;j++){
      const ridge=x=>-132+j*70+36*Math.sin(x/137+2*j)+17*Math.cos(x/78+j);
      c.fillStyle=p[4+j]; c.beginPath(); c.moveTo(0,0);
      for(let x=0;x<w+10;x+=10) c.lineTo(x,ridge(x));
      c.lineTo(w,0); c.fill();
      for(let x=0;x<w+30;x+=13+j*10) {
        const h=14+noise(x)*(j?94:51);
        pine(c,x,ridge(x)+9,h,p[4+j]);
      }
    }
    c.fillStyle=fade(c,-59,0,p[6],p[7]);
    c.beginPath(); c.moveTo(0,2);
    for(let x=0;x<w+8;x+=8) c.lineTo(x,-38+13*Math.cos(x/90)+8*Math.sin(x/48));
    c.lineTo(w,2); c.fill();
    c.fillStyle=fade(c,0,185,'#895039','#512d38','#271f34'); c.fillRect(0,0,w,bottom);
    for(let i=0;i<w*bottom/1700;i++){
      const x=noise(i)*w,y=noise(i+777)*bottom,r=4+noise(3*i)*17;
      poly(c,i%2?'#22163240':'#ffb6651c',x-r,y,x-r*.4,y-r*.6,x+r*.6,y-r*.5,x+r,y,x,y+r*.5);
    }
    for(let x=0;x<w+24;x+=20){
      const size=10+noise(x)*14;
      oval(c,'#3a2233aa',x,13,24,size);
      oval(c,p[7],x,6,24,size);
      oval(c,p[6],x,2,24,size*.66);
    }
    c.fillStyle=p[6]; c.fillRect(0,-9,w,15);
    for(let x=0;x<w;x+=6){
      const y=noise(x)*15-9;
      poly(c,p[7]+'99',x,y,x+8,y-7*noise(x+7),x+4,y);
      if(p[6]!==themes[4][6] && noise(x+11)>.86){
        const top=-12-noise(x)*18;
        poly(c,p[7],x-2,-7,x+2,-7,x+3,top);
        for(let j=0;j<5;j++) oval(c,x%4?'#fffde5':'#ffb929',x+3+Math.cos(j*tau/5)*4,top+Math.sin(j*tau/5)*4,3);
        oval(c,'#ff912a',x+3,top,2.4);
      }
    }
  }

  function draw(c,view,horizon,index,t) {
    const p=themes[index], {w,h,dpr}=view;
    const unit=Math.min(w/1050,h/830), width=w/unit, height=horizon/unit;
    c.save(); c.translate(0,horizon); c.scale(unit,unit);
    c.fillStyle=fade(c,-height,0,...p.slice(0,3)); c.fillRect(0,-height,width,height+1);
    const sx=width*.79, sy=-height*.73;
    const glow=c.createRadialGradient(sx,sy,45,sx,sy,232);
    glow.addColorStop(0,'#fffcc98c'); glow.addColorStop(1,'#ffefb200');
    oval(c,glow,sx,sy,232); oval(c,'#fffbd9',sx,sy,60);
    if(index===3) for(let i=0;i<100;i++)
      oval(c,'#ffffffbb',noise(i)*width,-noise(i+55)*height,1.4+Math.sin(t*2+i));
    const clouds=Math.ceil((width+420)/410);
    for(let i=0;i<clouds;i++){
      const x=(i*(width+420)/clouds+212+t*(7+i%3*3))%(width+420)-210;
      const y=-height*(.55+noise(i+26)*.4);
      c.save(); c.translate(x,y); c.scale(1+noise(i)*.65,.85+noise(i)*.4);
      c.fillStyle=index===3?'#ffc9df66':'#fffdf0df';
      c.beginPath(); c.moveTo(-145,0); c.quadraticCurveTo(-135,-19,-88,-17);
      c.bezierCurveTo(-88,-46,-57,-57,-35,-42);
      c.bezierCurveTo(-20,-111,56,-85,56,-39);
      c.quadraticCurveTo(98,-55,106,-18); c.quadraticCurveTo(137,-20,148,0);
      c.fill(); oval(c,'#ffffff80',12,10,87,3); c.restore();
    }
    const next=[w,h,dpr,index].join('/');
    if(next!==key){
      key=next;
      terrain.width=Math.ceil(w*dpr); terrain.height=Math.ceil(h*dpr);
      const layer=terrain.getContext('2d');
      layer.translate(0,terrain.height*.56); layer.scale(unit*dpr,unit*dpr);
      landscape(layer,width,h/unit*.44+1,p);
    }
    c.fillStyle="#271f34"; c.fillRect(0,0,width,h/unit);
    c.drawImage(terrain,0,-h/unit*.56,width,h/unit);
    for(let i=0;i<6;i++){
      const x=(t*38+width*.24)%(width+300)-i*33;
      const y=-height*.64+Math.sin(t+i*.4)*11+Math.abs(i-2)*13;
      const flap=8*Math.sin(t*5+i);
      c.strokeStyle='#234366aa'; c.lineWidth=3; c.beginPath();
      c.moveTo(x-11,y+flap); c.quadraticCurveTo(x-4,y-4,x,y+3);
      c.quadraticCurveTo(x+4,y-4,x+11,y+flap); c.stroke();
    }
    for(let i=0;i<55;i++){
      const x=(noise(i)*width+t*(9+i%9))%width;
      const y=index===4?(noise(i+10)*height+t*48)%height-height:-noise(i+10)*197-15+Math.sin(t+i)*12;
      oval(c,'#fffad9b0',x,y,1+noise(i+11)*2);
    }
    c.restore();
  }
  return {draw, themes};
})();
