self.onmessage=({data:{key,kind,island,args}})=>{
  function bitmap(buf) {
    const canvas=new OffscreenCanvas(buf.w,buf.h);
    canvas.getContext('2d').putImageData(new ImageData(buf.rgba(),buf.w,buf.h),0,0);
    return canvas.transferToImageBitmap();
  }
  if (kind==='chunk') {
    const canvas=bitmap(Sky.terrain.bakeBuf(island,...args));
    self.postMessage({key,kind,canvas},[canvas]);
    return;
  }
  const models=args.map(([box,entry])=>{
    const model=Sky.architecture.bake(island,box,entry);
    const {x,y,base,w,h,sign,name}=model;
    return {x,y,base,w,h,sign,name,canvas:bitmap(model.buf)};
  }).sort((a,b)=>a.base-b.base);
  self.postMessage({key,kind,models},models.map(model=>model.canvas));
};
