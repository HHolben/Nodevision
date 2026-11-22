// Per-track order-statistic AVL trees. Canonical events remain authoritative.
const height = n => n?.height || 0;
const size = n => n?.size || 0;
function refresh(n) { n.height = 1 + Math.max(height(n.left), height(n.right)); n.size = 1 + size(n.left) + size(n.right); return n; }
function right(n) { const x=n.left; n.left=x.right; x.right=n; refresh(n); return refresh(x); }
function left(n) { const x=n.right; n.right=x.left; x.left=n; refresh(n); return refresh(x); }
function balance(n) {
  refresh(n);
  if (height(n.left)-height(n.right)>1) { if(height(n.left.left)<height(n.left.right)) n.left=left(n.left); return right(n); }
  if (height(n.right)-height(n.left)>1) { if(height(n.right.right)<height(n.right.left)) n.right=right(n.right); return left(n); }
  return n;
}
const compare=(a,b)=>a.tick-b.tick || a.order-b.order || a.id-b.id;
function insert(root,node) { if(!root)return node; if(compare(node,root)<0)root.left=insert(root.left,node);else root.right=insert(root.right,node);return balance(root); }
function remove(root,key) {
  if(!root)return null;
  const c=compare(key,root);
  if(c<0)root.left=remove(root.left,key);else if(c>0)root.right=remove(root.right,key);else {
    if(!root.left)return root.right;if(!root.right)return root.left;
    let next=root.right;while(next.left)next=next.left;
    root.tick=next.tick;root.order=next.order;root.id=next.id;root.note=next.note;root.right=remove(root.right,next);
  }
  return balance(root);
}
export class MidiNoteOrder {
  constructor() { this.roots=new Map();this.keys=new Map();this.ids=new Map(); }
  add(note) {
    this.ids.set(note.id,note);
    if(note.on.deleted || note.off.deleted)return;
    const node={note,id:note.id,tick:note.on.tick,order:note.on.order,left:null,right:null,height:1,size:1};
    this.roots.set(note.track,insert(this.roots.get(note.track),node));
    this.keys.set(note,{tick:node.tick,order:node.order,id:node.id});
  }
  remove(note) {
    const key=this.keys.get(note);if(!key)return;
    const root=remove(this.roots.get(note.track),key);
    if(root)this.roots.set(note.track,root);else this.roots.delete(note.track);
    this.keys.delete(note);
  }
  byId(id) { return this.ids.get(id) || null; }
  count(track) { return size(this.roots.get(track)); }
  rank(note) {
    const key=this.keys.get(note);if(!key)return -1;
    let n=this.roots.get(note.track), rank=0;
    while(n){const c=compare(key,n);if(c<0)n=n.left;else if(c>0){rank+=size(n.left)+1;n=n.right;}else return rank+size(n.left);}
    return -1;
  }
  insertionRank(note) {
    const key={ tick:note.on.tick, order:note.on.order, id:note.id };
    let node=this.roots.get(note.track), rank=0;
    while(node){const c=compare(key,node);if(c<=0)node=node.left;else{rank+=size(node.left)+1;node=node.right;}}
    return rank;
  }
  range(track,start,count) {
    const result=[];const from=Math.max(0,Math.floor(start)), end=from+Math.max(0,Math.floor(count));
    function walk(node,base){if(!node||result.length>=end-from)return;const rank=base+size(node.left);if(from<rank)walk(node.left,base);if(rank>=from&&rank<end)result.push(node.note);if(rank+1<end)walk(node.right,rank+1);}
    walk(this.roots.get(track),0);return result;
  }
}
