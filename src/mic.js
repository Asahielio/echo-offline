class Capture extends AudioWorkletProcessor {
  constructor(){
    super();
    this.block=new Float32Array(1024);
    this.used=0;
  }
  process(inputs){
    const mono=inputs[0][0];
    if(mono)for(let i=0;i<mono.length;){
      const n=Math.min(mono.length-i,this.block.length-this.used);
      this.block.set(mono.subarray(i,i+n),this.used);
      this.used+=n;i+=n;
      if(this.used===this.block.length){
        this.port.postMessage(this.block,[this.block.buffer]);
        this.block=new Float32Array(1024);this.used=0
      }
    }
    return true;
  }
}
registerProcessor('capture',Capture);
