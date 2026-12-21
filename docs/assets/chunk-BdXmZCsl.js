/*! MIT License

Copyright (c) 2026 Bilal Abdullah Gürşen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE. */
function t(t,s,a,n,h){const o=t.x-s;if(n>.9995){const n=t.v+a*o,r=Math.exp(-a*h);t.x=s+(o+n*h)*r,t.v=(t.v-a*n*h)*r}else{const r=a*Math.sqrt(1-n*n),e=(t.v+n*a*o)/r,i=Math.exp(-n*a*h),x=Math.cos(r*h),c=Math.sin(r*h),v=(o*x+e*c)*i;t.x=s+v,t.v=i*r*(e*x-o*c)-n*a*v}const r=Math.abs(t.x-s)<5e-4*Math.max(1,Math.abs(s))&&Math.abs(t.v)<.005;return r&&(t.x=s,t.v=0),!r}const s=16,a=.6,n=137,h=60,o={w:81,h:51},r=(60-o.h)/2,e=137-o.w-2*r,i={sm:22,md:28,lg:36};function x(t,s,a){const n=[{x:t,t:s}];let h;return{move(s,o,r){for(n.push({x:s,t:o});n.length>2&&o-n[0].t>80;)n.shift();const i=s-t;if(!(void 0===h&&Math.abs(i)<3))return h=Math.min(1,Math.max(0,Number(a)+i/(e*r))),h},finish(t,s){if(void 0===h)return!a;const o=s-n[0].t,r=o>0&&o<=160?(t-n[0].x)/o:0;return Math.abs(r)>=.11?r>0:h>.5}}}function c(n,h,o,r,e,i,x,c){const v=e??o;if(c)return n.x=v,h.x=r?1:0,n.v=h.v=0,!1;const M=void 0===e&&Math.abs(n.x-v)>.08,u=void 0!==e?t(n,v,40,1,x):t(n,v,15,1-i,x),f=t(h,r||M?1:0,s,a,x);return u||f}export{n as a,e as b,c,i as h,r as i,o as k,x as s,h as t};
