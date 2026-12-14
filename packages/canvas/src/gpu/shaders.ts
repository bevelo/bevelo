export const WGSL = `struct U{c:vec4<f32>,v:vec4<f32>};@group(0) @binding(0) var<uniform> u:U;@group(0) @binding(1) var sm:sampler;@group(0) @binding(2) var tx:texture_2d<f32>;
struct V{@builtin(position) p:vec4<f32>,@location(0) l:vec2<f32>,@location(1) h:vec2<f32>,@location(2) f:vec4<f32>,@location(3) s:vec4<f32>,@location(4) q:vec4<f32>,@location(5) w:vec2<f32>,@location(6) cl:vec4<f32>,@location(7) uv:vec2<f32>};
@vertex fn vs(@builtin(vertex_index) i:u32,@location(0) b:vec4<f32>,@location(1) f:vec4<f32>,@location(2) s:vec4<f32>,@location(3) q:vec4<f32>,@location(4) cl:vec4<f32>,@location(5) uvr:vec4<f32>)->V{
var c=array<vec2<f32>,6>(vec2(-1.,-1.),vec2(1.,-1.),vec2(-1.,1.),vec2(-1.,1.),vec2(1.,-1.),vec2(1.,1.));
let h=abs(b.zw)*.5;let ps=abs(b.zw)*u.v.w;let lod=q.w<.5&&min(ps.x,ps.y)<6.;
let ext=select(max(q.y,0.)*.5+u.v.z,0.,lod);let cs=cos(q.z);let sn=sin(q.z);
let ctr=(b.xy+b.zw*.5)*u.c.x+u.c.yz;
let rx=(abs(cs)*(h.x+ext)+abs(sn)*(h.y+ext))*u.c.x;let ry=(abs(sn)*(h.x+ext)+abs(cs)*(h.y+ext))*u.c.x;
if(ctr.x+rx<0.||ctr.x-rx>u.v.x||ctr.y+ry<0.||ctr.y-ry>u.v.y){return V(vec4(2.,2.,0.,1.),vec2(0.),h,f,s,vec4(q.xyz,-1.),vec2(0.),cl,vec2(0.));}
let l=c[i]*(h+vec2(ext));let wp=b.xy+b.zw*.5+vec2(l.x*cs-l.y*sn,l.x*sn+l.y*cs);let p=wp*u.c.x+u.c.yz;
let uv=mix(uvr.xy,uvr.zw,clamp(l/max(h,vec2(1e-4))*.5+.5,vec2(0.),vec2(1.)));
return V(vec4(p.x/u.v.x*2.-1.,1.-p.y/u.v.y*2.,0.,1.),l,h,f,s,vec4(q.xyz,select(q.w,-1.,lod)),wp,cl,uv);}
@fragment fn fs(v:V)->@location(0) vec4<f32>{
if(v.cl.z>0.&&(v.w.x<v.cl.x||v.w.x>v.cl.x+v.cl.z||v.w.y<v.cl.y||v.w.y>v.cl.y+v.cl.w)){discard;}
if(v.q.w<-.5){return vec4(v.f.rgb*v.f.a,v.f.a);}
let a=u.v.z;let h=max(v.h,vec2(1e-4));var d:f32;
if(v.q.w>.5&&v.q.w<1.5){let k=length(v.l/h);let g=length(v.l/(h*h));d=select((k-1.)*k/max(g,1e-4),-min(h.x,h.y),k<1e-4);}
else{let r=clamp(v.q.x,0.,min(h.x,h.y));let t=abs(v.l)-(h-vec2(r));d=length(max(t,vec2(0.)))+min(max(t.x,t.y),0.)-r;}
let fc=1.-smoothstep(-a,a,d);
if(v.q.w>2.5){let tc=textureSampleLevel(tx,sm,v.uv,0.);return tc*v.f*fc;}
let fp=vec4(v.f.rgb*v.f.a,v.f.a)*fc;var sp=vec4(0.);
if(v.q.y>0.&&v.s.a>0.){sp=vec4(v.s.rgb*v.s.a,v.s.a)*(1.-smoothstep(-a,a,abs(d)-v.q.y*.5));}
return sp+fp*(1.-sp.a);}`;

export const GL_VS = `#version 300 es
uniform vec4 u_c,u_v;layout(location=0) in vec4 b;layout(location=1) in vec4 f;layout(location=2) in vec4 s;layout(location=3) in vec4 q;layout(location=4) in vec4 cl;layout(location=5) in vec4 uvr;
out vec2 l,h,wp,vuv;out vec4 vf,vs,vq,vcl;
void main(){const vec2 C[6]=vec2[6](vec2(-1.,-1.),vec2(1.,-1.),vec2(-1.,1.),vec2(-1.,1.),vec2(1.,-1.),vec2(1.,1.));
h=abs(b.zw)*.5;vec2 ps=abs(b.zw)*u_v.w;bool lod=q.w<.5&&min(ps.x,ps.y)<6.;
float ext=lod?0.:max(q.y,0.)*.5+u_v.z;float cs=cos(q.z),sn=sin(q.z);
vec2 ctr=(b.xy+b.zw*.5)*u_c.x+u_c.yz;
float rx=(abs(cs)*(h.x+ext)+abs(sn)*(h.y+ext))*u_c.x,ry=(abs(sn)*(h.x+ext)+abs(cs)*(h.y+ext))*u_c.x;
if(ctr.x+rx<0.||ctr.x-rx>u_v.x||ctr.y+ry<0.||ctr.y-ry>u_v.y){gl_Position=vec4(2.,2.,0.,1.);l=vec2(0.);wp=vec2(0.);vuv=vec2(0.);vf=f;vs=s;vcl=cl;vq=vec4(q.xyz,-1.);return;}
l=C[gl_VertexID]*(h+vec2(ext));wp=b.xy+b.zw*.5+vec2(l.x*cs-l.y*sn,l.x*sn+l.y*cs);vec2 p=wp*u_c.x+u_c.yz;
vuv=mix(uvr.xy,uvr.zw,clamp(l/max(h,vec2(1e-4))*.5+.5,vec2(0.),vec2(1.)));
gl_Position=vec4(p.x/u_v.x*2.-1.,1.-p.y/u_v.y*2.,0.,1.);vf=f;vs=s;vcl=cl;vq=vec4(q.xyz,lod?-1.:q.w);}`;

export const GL_FS = `#version 300 es
precision highp float;uniform vec4 u_v;uniform sampler2D u_tex;in vec2 l,h,wp,vuv;in vec4 vf,vs,vq,vcl;out vec4 o;
void main(){if(vcl.z>0.&&(wp.x<vcl.x||wp.x>vcl.x+vcl.z||wp.y<vcl.y||wp.y>vcl.y+vcl.w))discard;
if(vq.w<-.5){o=vec4(vf.rgb*vf.a,vf.a);return;}
float a=u_v.z;vec2 s=max(h,vec2(1e-4));float d;
if(vq.w>.5&&vq.w<1.5){float k=length(l/s),g=length(l/(s*s));d=k<1e-4?-min(s.x,s.y):(k-1.)*k/max(g,1e-4);}
else{float r=clamp(vq.x,0.,min(s.x,s.y));vec2 t=abs(l)-(s-vec2(r));d=length(max(t,vec2(0.)))+min(max(t.x,t.y),0.)-r;}
float fc=1.-smoothstep(-a,a,d);
if(vq.w>2.5){o=texture(u_tex,vuv)*vf*fc;return;}
vec4 fp=vec4(vf.rgb*vf.a,vf.a)*fc,sp=vec4(0.);
if(vq.y>0.&&vs.a>0.)sp=vec4(vs.rgb*vs.a,vs.a)*(1.-smoothstep(-a,a,abs(d)-vq.y*.5));
o=sp+fp*(1.-sp.a);}`;
