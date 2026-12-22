// Sideways till photos have many short blocks of digits aligned with a
// longer column of labels. Require independent agreement in both columns.
// A wide photo, a single barcode or a table edge is insufficient evidence.
export function receiptQuarterTurn({data,width:w,height:h}){
 if(w<1.35*h||h<120||w*h>800000||data.length!==w*h*4)return 0;
 const columns=[new Float32Array(w),new Float32Array(w)];
 const margin=Math.floor(h*.1),radius=Math.max(3,Math.round(h/55));
 const gray=i=>(data[4*i]+2*data[4*i+1]+data[4*i+2])*.25;
 for(let x=radius;x<w-radius;x++){
  for(let y=margin;y<h-margin;y++){
   const i=y*w+x,base=(gray(i-radius)+gray(i+radius)+gray(i-radius*w)+gray(i+radius*w))*.25;
   if(base>110&&base-gray(i)>29)columns[+(y>=h/2)][x]++;
  }
 }
 const densities=columns.map(col=>col.reduce((a,b)=>a+b,0)/w);
 const [light,heavy]=[...densities].sort((a,b)=>a-b);
 if(light<h*.004||heavy<1.35*light||heavy>light*8)return 0;
 let rows=0,aligned=0,inside=false,paired=false;
 for(let x=1;x<w-1;x++){
  const signals=columns.map((col,k)=>(col[x-1]+col[x]*2+col[x+1])/(4*densities[k]));
  if(Math.max(...signals)>1.35){
   if(!inside){rows++;inside=true;paired=false;continue;}
   if(!paired&&Math.min(...signals)>.85){aligned++;paired=true;}
  }else if(Math.max(...signals)<.65)inside=false;
 }
 if(aligned<7||aligned<rows*.45)return 0;
 return densities[0]>densities[1]?90:-90;
}

// Estimate printed baselines on a small, aspect-preserving preview. The
// receipt edge, car interior and isolated horizontal rules are poor guides.
export function receiptTilt({data,width:w,height:h}){
 if(w<80||h<80||w*h>800000||data.length!==w*h*4)return 0;
 const n=w*h,stride=w+1,gray=new Uint8Array(n),sum=new Uint32Array(stride*(h+1));
 for(let y=0;y<h;y++){
  let row=0;
  for(let x=0;x<w;x++){
   const i=y*w+x,p=i*4;
   gray[i]=(data[p]+2*data[p+1]+data[p+2])>>2;
   row+=gray[i];sum[(y+1)*stride+x+1]=row+sum[y*stride+x+1];
  }
 }
 const ink=new Uint8Array(n),radius=8,side=radius*2+1;
 for(let y=radius;y<h-radius;y++)for(let x=radius;x<w-radius;x++){
  const i=y*w+x,a=(y-radius)*stride+x-radius,b=a+side*stride;
  const light=(sum[b+side]-sum[b]-sum[a+side]+sum[a])/(side*side);
  if(light>=105&&light-gray[i]>22)ink[i]=1;
 }
 const stack=new Int32Array(n),offsets=[-w-1,-w,-w+1,-1,1,w-1,w,w+1];
 const points=[];
 for(let i=0;i<n;i++){
  if(!ink[i])continue;
  let used=1,size=0,left=w,right=0,top=h,bottom=0;
  ink[i]=0;stack[0]=i;
  while(used){
   const j=stack[--used],x=j%w,y=(j/w)|0;
   left=Math.min(x,left);right=Math.max(x,right);top=Math.min(y,top);bottom=Math.max(y,bottom);size++;
   for(const step of offsets)if(ink[j+step]){ink[j+step]=0;stack[used++]=j+step;}
  }
  const height=bottom-top+1,width=right-left+1;
  if(size<3||size>900||height<3||height>35||width>45||width>4*height||height>10*width||top<h*.06||top>h*.94)continue;
  points.push([(left+right)/2,bottom,Math.sqrt(Math.min(size,80))]);
 }
 if(points.length<80||points.length>12000)return 0;
 // At the correct angle the bottoms of many letters fall in the same band.
 // Smooth over adjacent pixels and require agreement across the receipt.
 const bins=new Float32Array(2*w+h+4);
 function energy(degrees,subset){
  bins.fill(0);
  const angle=degrees*Math.PI/180,s=Math.sin(angle),c=Math.cos(angle);
  for(const [x,y,weight] of subset)bins[Math.round(y*c-x*s)+w+1]+=weight;
  let score=0;
  for(let k=1;k<bins.length-1;k++)score+=(bins[k-1]+2*bins[k]+bins[k+1])**2;
  return score;
 }
 const scores=[];
 for(let degrees=-32;degrees<=32;degrees+=.5)scores.push({degrees,score:energy(degrees,points)});
 scores.sort((a,b)=>b.score-a.score);
 const best=scores[0],other=scores.find(t=>Math.abs(t.degrees-best.degrees)>=3);
 if(Math.abs(best.degrees)<5||Math.abs(best.degrees)>=32||best.score<other.score*1.055)return 0;
 for(const half of [points.filter(p=>p[1]<h/2),points.filter(p=>p[1]>=h/2)]){
  if(half.length<25||energy(best.degrees,half)<1.06*energy(0,half))return 0;
 }
 return best.degrees;
}

// A rotated photo may already sit on a solid border. Project every
// non-background preview pixel, including stray digits at the margins.
// Non-uniform corners keep the whole rotated frame.
export function tiltedBounds(source,degrees,preview){
 const angle=-degrees*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
 const fullWidth=Math.ceil(c*source.width+Math.abs(s)*source.height);
 const fullHeight=Math.ceil(c*source.height+Math.abs(s)*source.width);
 const full={width:fullWidth,height:fullHeight,cx:fullWidth/2,cy:fullHeight/2};
 if(!degrees||!preview)return full;
 const {width:w,height:h,data}=preview;
 const uniform=i=>Math.max(Math.abs(data[i]-data[0]),Math.abs(data[i+1]-data[1]),Math.abs(data[i+2]-data[2]))<=5;
 for(const x of [0,w-3])for(const y of [0,h-3]){
  for(let j=0;j<3;j++)for(let i=0;i<3;i++)if(!uniform(4*((y+j)*w+x+i)))return full;
 }
 let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
 for(let i=0;i<w*h;i++){
  if(uniform(4*i))continue;
  const x=((i%w+.5)/w-.5)*source.width,y=(((i/w|0)+.5)/h-.5)*source.height;
  const u=c*x-s*y,v=s*x+c*y;
  x0=Math.min(x0,u);x1=Math.max(x1,u);y0=Math.min(y0,v);y1=Math.max(y1,v);
 }
 if(x1-x0<source.width*.25||y1-y0<source.height*.25)return full;
 const pad=Math.max(12,source.width/w*5,source.height/h*5);
 return {width:Math.ceil(x1-x0+2*pad),height:Math.ceil(y1-y0+2*pad),cx:pad-x0,cy:pad-y0};
}
