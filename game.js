import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.185.1/+esm';
import * as CANNON from 'https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/+esm';

const $ = (id) => document.getElementById(id);
const cfg = window.CRASHWORLD_CONFIG || {};

const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bb8cb);
scene.fog = new THREE.FogExp2(0xaabcc6, 0.0032);

const camera = new THREE.PerspectiveCamera(66, innerWidth / innerHeight, 0.08, 1000);
camera.position.set(0, 5, 10);

const hemi = new THREE.HemisphereLight(0xd9efff, 0x494335, 1.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.5);
sun.position.set(50, 80, 20);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -100;
sun.shadow.camera.right = 100;
sun.shadow.camera.top = 100;
sun.shadow.camera.bottom = -100;
scene.add(sun);

const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
world.broadphase = new CANNON.SAPBroadphase(world);
world.allowSleep = true;
world.defaultContactMaterial.friction = 0.42;
world.defaultContactMaterial.restitution = 0.04;

const groundMat = new THREE.MeshStandardMaterial({ color: 0x626c70, roughness: 0.96, metalness: 0 });
const roadMat = new THREE.MeshStandardMaterial({ color: 0x23282c, roughness: 0.93 });
const laneMat = new THREE.MeshBasicMaterial({ color: 0xd7d0a8 });
const buildingMats = [0x6c747c, 0x87837d, 0x53616b, 0x777d70, 0x655f62].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.86 }));
const hazardMat = new THREE.MeshStandardMaterial({ color: 0xe04f25, roughness: 0.5, metalness: 0.45 });
const darkMetal = new THREE.MeshStandardMaterial({ color: 0x20252a, roughness: 0.45, metalness: 0.65 });

const syncObjects = [];
const spawned = [];
const traffic = [];
const keys = new Set();
let started = false;
let cameraMode = 0;
let damage = 0;
let shake = 0;
let lastImpact = 0;
let rainPoints = null;
let rainVelocities = null;
let crusherPhase = 0;
let liveWeatherData = null;
let spotifyConnected = false;
let localTracks = [];
let localIndex = 0;

const cities = {
  chandigarh: { name: 'Chandigarh', lat: 30.7333, lon: 76.7794 },
  delhi: { name: 'Delhi', lat: 28.6139, lon: 77.2090 },
  mumbai: { name: 'Mumbai', lat: 19.0760, lon: 72.8777 },
  bengaluru: { name: 'Bengaluru', lat: 12.9716, lon: 77.5946 },
  hamirpur: { name: 'Hamirpur', lat: 31.6862, lon: 76.5213 }
};

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 2800);
}

function addGround() {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(360, 360), groundMat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  scene.add(mesh);
  const body = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
  body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(body);
}

function addBox({ x, y, z, sx, sy, sz, material, mass = 0, quat = null, tag = '' }) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx * 2, sy * 2, sz * 2), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (quat) mesh.quaternion.copy(quat);
  scene.add(mesh);

  const body = new CANNON.Body({ mass, shape: new CANNON.Box(new CANNON.Vec3(sx, sy, sz)) });
  body.position.set(x, y, z);
  if (quat) body.quaternion.set(quat.x, quat.y, quat.z, quat.w);
  body.userData = { tag };
  world.addBody(body);
  if (mass > 0) syncObjects.push({ mesh, body });
  return { mesh, body };
}

function addRoadsAndCity() {
  const roadWidth = 12;
  const roads = [-72, -36, 0, 36, 72];
  roads.forEach(p => {
    const r1 = new THREE.Mesh(new THREE.PlaneGeometry(180, roadWidth), roadMat);
    r1.rotation.x = -Math.PI / 2; r1.position.set(0, 0.012, p); r1.receiveShadow = true; scene.add(r1);
    const r2 = new THREE.Mesh(new THREE.PlaneGeometry(roadWidth, 180), roadMat);
    r2.rotation.x = -Math.PI / 2; r2.position.set(p, 0.014, 0); r2.receiveShadow = true; scene.add(r2);

    for (let s = -84; s <= 84; s += 8) {
      const a = new THREE.Mesh(new THREE.PlaneGeometry(3.2, .13), laneMat);
      a.rotation.x = -Math.PI / 2; a.position.set(s, .022, p); scene.add(a);
      const b = new THREE.Mesh(new THREE.PlaneGeometry(.13, 3.2), laneMat);
      b.rotation.x = -Math.PI / 2; b.position.set(p, .024, s); scene.add(b);
    }
  });

  const blockCenters = [-54, -18, 18, 54];
  for (const x of blockCenters) for (const z of blockCenters) {
    if (Math.abs(x - 18) < 2 && Math.abs(z - 18) < 2) continue;
    const count = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const sx = 4 + Math.random() * 4;
      const sz = 4 + Math.random() * 4;
      const sy = 4 + Math.random() * 14;
      const ox = (Math.random() - .5) * 13;
      const oz = (Math.random() - .5) * 13;
      addBox({ x: x + ox, y: sy, z: z + oz, sx, sy, sz, material: buildingMats[(i + Math.abs(x + z)) % buildingMats.length], tag: 'building' });
    }
  }

  for (let i = -90; i <= 90; i += 18) {
    addStreetLight(-7.2, i);
    addStreetLight(7.2, i);
    addStreetLight(i, -7.2, true);
    addStreetLight(i, 7.2, true);
  }
}

function addStreetLight(x, z, rotate = false) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.07, .09, 4.5, 8), darkMetal);
  pole.position.set(x, 2.25, z); pole.castShadow = true; scene.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, .08, .08), darkMetal);
  arm.position.set(x + (rotate ? 0 : .5), 4.4, z + (rotate ? .5 : 0));
  if (rotate) arm.rotation.y = Math.PI / 2;
  scene.add(arm);
}

function createPlayerCar() {
  const body = new CANNON.Body({ mass: 1180, linearDamping: 0.12, angularDamping: 0.94 });
  body.addShape(new CANNON.Box(new CANNON.Vec3(1.05, .45, 2.15)));
  body.position.set(0, 1.1, 14);
  body.allowSleep = false;
  body.userData = { tag: 'player' };
  world.addBody(body);

  const group = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.BoxGeometry(2.1, .72, 4.3), new THREE.MeshStandardMaterial({ color: 0xe84926, metalness: .6, roughness: .26 }));
  shell.position.y = .05; shell.castShadow = true; group.add(shell);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.72, .65, 1.9), new THREE.MeshStandardMaterial({ color: 0x171d24, metalness: .25, roughness: .18 }));
  cabin.position.set(0, .63, -.15); cabin.castShadow = true; group.add(cabin);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.14, .2, .18), darkMetal); bumper.position.set(0, -.12, -2.2); group.add(bumper);
  const wheelGeo = new THREE.CylinderGeometry(.42, .42, .28, 18);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: .8 });
  const wheelPositions = [[-1.06,-.25,-1.35],[1.06,-.25,-1.35],[-1.06,-.25,1.35],[1.06,-.25,1.35]];
  wheelPositions.forEach(([x,y,z]) => { const w = new THREE.Mesh(wheelGeo,wheelMat); w.rotation.z=Math.PI/2; w.position.set(x,y,z); w.castShadow=true; group.add(w); });
  scene.add(group);
  syncObjects.push({ mesh: group, body });

  body.addEventListener('collide', e => {
    const now = performance.now();
    if (now - lastImpact < 90) return;
    lastImpact = now;
    let impact = 0;
    try { impact = Math.abs(e.contact.getImpactVelocityAlongNormal()); } catch { impact = body.velocity.length(); }
    if (impact > 5) {
      const add = Math.min(25, Math.pow(impact - 4, 1.16) * .72);
      damage = Math.min(100, damage + add);
      shake = Math.min(1.5, impact / 17);
      if (impact > 12) toast(`Heavy impact • ${Math.round(impact * 3.6)} km/h equivalent`);
      updateDamageHud();
    }
  });
  return { body, group, yaw: Math.PI, speed: 0 };
}

let player;
function resetCar() {
  player.body.position.set(0, 1.2, 14);
  player.body.velocity.setZero();
  player.body.angularVelocity.setZero();
  player.yaw = Math.PI;
  player.body.quaternion.setFromEuler(0, player.yaw, 0);
  damage = 0; updateDamageHud();
  toast('Vehicle reset');
}

function updateDamageHud() {
  const integrity = Math.max(0, Math.round(100 - damage));
  $('integrity').textContent = `${integrity}%`;
  $('damageFill').style.width = `${integrity}%`;
  player?.group?.children?.[0]?.material?.color?.setHSL(.035, .78, Math.max(.22, .5 - damage / 300));
}

function createTrafficCar(x, z, axis = 'z', dir = 1, color = 0x4b79b8) {
  const body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
  body.addShape(new CANNON.Box(new CANNON.Vec3(.9, .4, 1.8)));
  body.position.set(x, .55, z);
  body.userData = { tag: 'traffic' };
  world.addBody(body);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.8, .8, 3.6), new THREE.MeshStandardMaterial({ color, metalness:.35, roughness:.36 }));
  mesh.castShadow = true; scene.add(mesh);
  const item = { body, mesh, axis, dir, baseSpeed: 5 + Math.random()*7 };
  traffic.push(item);
  return item;
}

function setTraffic(mode) {
  traffic.forEach(t => { world.removeBody(t.body); scene.remove(t.mesh); });
  traffic.length = 0;
  const counts = { off:0, light:8, normal:16, heavy:27, chaos:42 };
  const count = counts[mode] ?? 16;
  const roads = [-72,-36,0,36,72];
  const colors = [0x4775a8,0xc4aa45,0x8d3e3e,0x4d845a,0xb4b5b8,0x744c8e];
  for (let i=0;i<count;i++) {
    const axis = Math.random()>.5?'z':'x';
    const road = roads[Math.floor(Math.random()*roads.length)] + (Math.random()>.5?2.7:-2.7);
    const along = -80 + Math.random()*160;
    createTrafficCar(axis==='z'?road:along, axis==='z'?along:road, axis, Math.random()>.5?1:-1, colors[i%colors.length]);
  }
}

function addHazards() {
  // Mega ramp
  const rq = new THREE.Quaternion().setFromEuler(-Math.PI/10,0,0);
  addBox({x:-27,y:1.5,z:-15,sx:4.6,sy:.28,sz:9,material:darkMetal,quat:rq,tag:'ramp'});

  // Hammer pivot and arm
  addBox({x:27,y:2.5,z:0,sx:.6,sy:2.5,sz:.6,material:darkMetal,tag:'hammer-pivot'});
  const hammerBody = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
  hammerBody.addShape(new CANNON.Box(new CANNON.Vec3(5.5,.5,.55)), new CANNON.Vec3(5.5,0,0));
  hammerBody.position.set(27, 4.8, 0);
  hammerBody.angularVelocity.set(0, 2.15, 0);
  hammerBody.userData = { tag:'hammer' };
  world.addBody(hammerBody);
  const pivot = new THREE.Group(); pivot.position.set(27,4.8,0);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(11,1,1.1),hazardMat); arm.position.x=5.5; arm.castShadow=true; pivot.add(arm);
  const head = new THREE.Mesh(new THREE.BoxGeometry(2.6,2.6,2.8),hazardMat); head.position.x=10.5; head.castShadow=true; pivot.add(head);
  scene.add(pivot);
  syncObjects.push({mesh:pivot,body:hammerBody});

  // Crusher
  addBox({x:56,y:3,z:-35,sx:.6,sy:3,sz:4,material:darkMetal,tag:'crusher'});
  addBox({x:68,y:3,z:-35,sx:.6,sy:3,sz:4,material:darkMetal,tag:'crusher'});
  const plateBody = new CANNON.Body({mass:0,type:CANNON.Body.KINEMATIC,shape:new CANNON.Box(new CANNON.Vec3(5.8,.55,3.7))});
  plateBody.position.set(62,6.5,-35); plateBody.userData={tag:'crusher-plate'}; world.addBody(plateBody);
  const plateMesh = new THREE.Mesh(new THREE.BoxGeometry(11.6,1.1,7.4),hazardMat); plateMesh.castShadow=true; scene.add(plateMesh);
  syncObjects.push({mesh:plateMesh,body:plateBody});
  window.__crusherBody = plateBody;
}

function spawnAhead(type) {
  const forward = new THREE.Vector3(Math.sin(player.yaw),0,Math.cos(player.yaw));
  const p = new THREE.Vector3(player.body.position.x,0,player.body.position.z).add(forward.multiplyScalar(-10));
  if (type==='ramp') {
    const q = new THREE.Quaternion().setFromEuler(-Math.PI/12, player.yaw, 0);
    const obj = addBox({x:p.x,y:1.1,z:p.z,sx:3.2,sy:.25,sz:5.5,material:darkMetal,quat:q,tag:'spawn-ramp'}); spawned.push(obj);
  } else {
    const obj = addBox({x:p.x,y:1,z:p.z,sx:3.3,sy:1,sz:.4,material:hazardMat,tag:'spawn-barrier'}); spawned.push(obj);
  }
  toast(`${type==='ramp'?'Ramp':'Barrier'} spawned`);
}

function clearSpawned() {
  spawned.splice(0).forEach(o=>{ scene.remove(o.mesh); world.removeBody(o.body); });
  toast('Spawned objects cleared');
}

function updatePlayer(dt) {
  const body = player.body;
  const forwardInput = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const steerInput = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
  const speed = Math.hypot(body.velocity.x, body.velocity.z);
  const maxForward = 43;
  const maxReverse = 13;
  const target = forwardInput >= 0 ? forwardInput * maxForward : forwardInput * maxReverse;
  const heading = new CANNON.Vec3(-Math.sin(player.yaw),0,-Math.cos(player.yaw));
  const currentForward = body.velocity.dot(heading);
  const accel = forwardInput === 0 ? 0 : (forwardInput > 0 ? 19 : 13);
  const correction = THREE.MathUtils.clamp(target-currentForward,-accel*dt*5,accel*dt*5);
  body.velocity.x += heading.x * correction;
  body.velocity.z += heading.z * correction;

  if (forwardInput === 0) {
    body.velocity.x *= Math.pow(.985, dt*60);
    body.velocity.z *= Math.pow(.985, dt*60);
  }
  if (keys.has('Space')) { body.velocity.x *= Math.pow(.90,dt*60); body.velocity.z *= Math.pow(.90,dt*60); }

  const steerScale = THREE.MathUtils.clamp(speed/5,0,1) * THREE.MathUtils.clamp(1-speed/65,.45,1);
  player.yaw += steerInput * (currentForward >= -1 ? 1 : -1) * 1.45 * steerScale * dt;
  body.quaternion.setFromEuler(0,player.yaw,0);
  body.angularVelocity.set(0,0,0);
  if (body.position.y < -8 || Math.abs(body.position.x)>180 || Math.abs(body.position.z)>180) resetCar();

  player.speed = speed;
  $('speed').textContent = Math.round(speed*3.6);
  $('gear').textContent = currentForward < -1 ? 'R' : speed < .4 ? 'N' : Math.min(6,Math.max(1,Math.ceil(speed/7)));
}

function updateTraffic() {
  const mode = $('trafficSelect').value;
  const mult = mode==='chaos'?1.7:mode==='heavy'?.82:1;
  traffic.forEach((t,i)=>{
    const speed = t.baseSpeed*mult;
    if (t.axis==='z') {
      t.body.velocity.set(0,0,t.dir*speed);
      t.body.quaternion.setFromEuler(0,t.dir>0?0:Math.PI,0);
      if (t.body.position.z>88) t.body.position.z=-88;
      if (t.body.position.z<-88) t.body.position.z=88;
    } else {
      t.body.velocity.set(t.dir*speed,0,0);
      t.body.quaternion.setFromEuler(0,t.dir>0?-Math.PI/2:Math.PI/2,0);
      if (t.body.position.x>88) t.body.position.x=-88;
      if (t.body.position.x<-88) t.body.position.x=88;
    }
    t.mesh.position.copy(t.body.position);
    t.mesh.quaternion.copy(t.body.quaternion);
  });
}

function updateHazards(dt) {
  crusherPhase += dt;
  const plate = window.__crusherBody;
  if (plate) {
    const oldY = plate.position.y;
    const y = 4.2 + 2.4 * (0.5 + 0.5*Math.sin(crusherPhase*1.8));
    plate.position.y = y;
    plate.velocity.set(0,(y-oldY)/Math.max(dt,.001),0);
  }
}

function updateCamera(dt) {
  const pos = new THREE.Vector3(player.body.position.x,player.body.position.y,player.body.position.z);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0,player.yaw,0));
  let desired, look;
  if (cameraMode===0) {
    desired = new THREE.Vector3(0,3.4,8.7).applyQuaternion(q).add(pos);
    look = new THREE.Vector3(0,.7,-5).applyQuaternion(q).add(pos);
  } else if (cameraMode===1) {
    desired = new THREE.Vector3(0,.82,-1.15).applyQuaternion(q).add(pos);
    look = new THREE.Vector3(0,.7,-14).applyQuaternion(q).add(pos);
  } else {
    const t=performance.now()/1000;
    desired = new THREE.Vector3(Math.sin(t*.35)*9,5.6,Math.cos(t*.35)*9).add(pos);
    look = pos.clone().add(new THREE.Vector3(0,.5,0));
  }
  camera.position.lerp(desired, 1-Math.pow(.001,dt));
  if (shake>0) {
    camera.position.x += (Math.random()-.5)*shake;
    camera.position.y += (Math.random()-.5)*shake*.5;
    shake*=Math.pow(.08,dt);
  }
  camera.lookAt(look);
}

function createRain(intensity=1) {
  if (rainPoints) { scene.remove(rainPoints); rainPoints.geometry.dispose(); rainPoints.material.dispose(); rainPoints=null; }
  if (intensity<=0) return;
  const count = Math.round(1400*intensity);
  const arr = new Float32Array(count*3);
  rainVelocities = new Float32Array(count);
  for(let i=0;i<count;i++) { arr[i*3]=(Math.random()-.5)*120; arr[i*3+1]=Math.random()*45+2; arr[i*3+2]=(Math.random()-.5)*120; rainVelocities[i]=24+Math.random()*18; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.BufferAttribute(arr,3));
  const mat = new THREE.PointsMaterial({color:0xcce8ff,size:.065,transparent:true,opacity:.7});
  rainPoints = new THREE.Points(geo,mat); scene.add(rainPoints);
}

function updateRain(dt) {
  if (!rainPoints) return;
  const a=rainPoints.geometry.attributes.position;
  for(let i=0;i<a.count;i++) { a.array[i*3+1]-=rainVelocities[i]*dt; a.array[i*3]+=(liveWeatherData?.wind_speed_10m||0)*.006*dt; if(a.array[i*3+1]<0) a.array[i*3+1]=45+Math.random()*10; }
  a.needsUpdate=true;
  rainPoints.position.x=player.body.position.x; rainPoints.position.z=player.body.position.z;
}

function applyWeather(kind, fromLive=false) {
  const label = $('weatherLabel');
  if (kind==='clear') { createRain(0); scene.fog.density=.0027; label.textContent=fromLive?'LIVE • CLEAR':'CLEAR'; }
  if (kind==='rain') { createRain(.8); scene.fog.density=.0045; label.textContent=fromLive?'LIVE • RAIN':'RAIN'; }
  if (kind==='storm') { createRain(1.5); scene.fog.density=.0065; label.textContent=fromLive?'LIVE • STORM':'STORM'; }
  if (kind==='fog') { createRain(.08); scene.fog.density=.018; label.textContent=fromLive?'LIVE • FOG':'FOG'; }
}

async function fetchLiveWeather() {
  const city = cities[$('citySelect').value] || cities.chandigarh;
  $('cityLabel').textContent=city.name;
  $('weatherLabel').textContent='LIVE • LOADING';
  try {
    const u = new URL('https://api.open-meteo.com/v1/forecast');
    u.search = new URLSearchParams({latitude:city.lat,longitude:city.lon,current:'temperature_2m,precipitation,rain,weather_code,cloud_cover,wind_speed_10m,is_day',timezone:'auto'});
    const r = await fetch(u); if(!r.ok) throw new Error('weather unavailable');
    const d = await r.json(); liveWeatherData=d.current||{};
    const code=liveWeatherData.weather_code??0;
    const precip=liveWeatherData.precipitation??0;
    let kind='clear';
    if ([45,48].includes(code)) kind='fog'; else if(code>=95) kind='storm'; else if(precip>0 || (code>=51&&code<=82)) kind='rain';
    applyWeather(kind,true);
    $('weatherLabel').textContent += ` • ${Math.round(liveWeatherData.temperature_2m ?? 0)}°C`;
    if ($('timeSelect').value==='live') applyTime(liveWeatherData.is_day ? 'day':'night', true);
  } catch(e) {
    applyWeather('clear'); $('weatherLabel').textContent='LIVE UNAVAILABLE • CLEAR'; toast('Live weather unavailable — using clear weather');
  }
}

function applyTime(mode, live=false) {
  if (mode==='live' && !live) { const h=new Date().getHours(); mode=h>=6&&h<18?'day':h>=18&&h<20?'sunset':'night'; }
  if(mode==='day'){scene.background.set(0x9bb8cb);scene.fog.color.set(0xaabcc6);hemi.intensity=1.6;sun.intensity=2.5;renderer.toneMappingExposure=1.05;}
  if(mode==='sunset'){scene.background.set(0xb86e57);scene.fog.color.set(0xc28573);hemi.intensity=.9;sun.intensity=1.7;sun.color.set(0xffb173);renderer.toneMappingExposure=.9;}
  else sun.color.set(0xffffff);
  if(mode==='night'){scene.background.set(0x07101f);scene.fog.color.set(0x0d1724);hemi.intensity=.28;sun.intensity=.16;renderer.toneMappingExposure=.62;}
  $('timeLabel').textContent=(live?'LIVE • ':'')+mode.toUpperCase();
}

function syncPhysics() {
  syncObjects.forEach(({mesh,body})=>{mesh.position.copy(body.position);mesh.quaternion.copy(body.quaternion);});
}

// --------------------------- Spotify PKCE ---------------------------
const SPOTIFY_SCOPES = 'user-read-private user-read-playback-state user-modify-playback-state user-read-currently-playing';
const spotifyKey = 'crashworld_spotify';
function spotifyConfigOk(){ return Boolean(cfg.SPOTIFY_CLIENT_ID && String(cfg.SPOTIFY_CLIENT_ID).trim()); }
function randomString(n=64){const c='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';const a=crypto.getRandomValues(new Uint8Array(n));return [...a].map(x=>c[x%c.length]).join('');}
function b64url(bytes){return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');}
async function sha256(s){return new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));}
function spotifyRedirect(){return `${location.origin}${location.pathname}`;}
async function connectSpotify(){
  if(!spotifyConfigOk()){toast('Spotify is optional: add your Client ID in config.js to enable it');$('spotifyStatus').textContent='Spotify is not configured on this deployment. The game and local music still work normally.';return;}
  const verifier=randomString(72),state=randomString(24),challenge=b64url(await sha256(verifier));
  sessionStorage.setItem('cw_spotify_verifier',verifier);sessionStorage.setItem('cw_spotify_state',state);
  const u=new URL('https://accounts.spotify.com/authorize');u.search=new URLSearchParams({client_id:cfg.SPOTIFY_CLIENT_ID,response_type:'code',redirect_uri:spotifyRedirect(),scope:SPOTIFY_SCOPES,state,code_challenge_method:'S256',code_challenge:challenge});
  location.href=u;
}
async function exchangeSpotifyCode(code){
  const verifier=sessionStorage.getItem('cw_spotify_verifier'); if(!verifier) throw new Error('Missing PKCE verifier');
  const body=new URLSearchParams({client_id:cfg.SPOTIFY_CLIENT_ID,grant_type:'authorization_code',code,redirect_uri:spotifyRedirect(),code_verifier:verifier});
  const r=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});if(!r.ok)throw new Error('Spotify token exchange failed');
  const t=await r.json();storeSpotifyToken(t);sessionStorage.removeItem('cw_spotify_verifier');sessionStorage.removeItem('cw_spotify_state');
}
function storeSpotifyToken(t){const prev=JSON.parse(localStorage.getItem(spotifyKey)||'{}');localStorage.setItem(spotifyKey,JSON.stringify({access_token:t.access_token,refresh_token:t.refresh_token||prev.refresh_token,expires_at:Date.now()+(t.expires_in||3600)*1000-30000}));}
async function spotifyToken(){
  let t=JSON.parse(localStorage.getItem(spotifyKey)||'{}'); if(!t.access_token)return null;
  if(Date.now()<Number(t.expires_at||0))return t.access_token;
  if(!t.refresh_token)return null;
  const body=new URLSearchParams({client_id:cfg.SPOTIFY_CLIENT_ID,grant_type:'refresh_token',refresh_token:t.refresh_token});
  const r=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});if(!r.ok)return null;const n=await r.json();storeSpotifyToken(n);return n.access_token;
}
async function spotifyApi(path,options={}){const token=await spotifyToken();if(!token)throw new Error('Spotify not connected');const h={...(options.headers||{}),Authorization:`Bearer ${token}`};const r=await fetch(`https://api.spotify.com/v1${path}`,{...options,headers:h});if(r.status===204)return null;if(!r.ok)throw new Error(`Spotify ${r.status}`);return r.json();}
async function refreshSpotifyUi(){
  try { const token=await spotifyToken(); if(!token){spotifyConnected=false;return;} const me=await spotifyApi('/me'); spotifyConnected=true;$('spotifyBtn').textContent='Spotify ✓';$('spotifyStatus').textContent=`Connected as ${me.display_name||me.id}. Playback controls use your active Spotify device.`; const p=await spotifyApi('/me/player'); if(p?.item)$('trackTitle').textContent=`${p.item.name} — ${p.item.artists?.[0]?.name||'Spotify'}`; }
  catch(e){spotifyConnected=false;$('spotifyBtn').textContent='Connect Spotify';}
}
async function handleSpotifyCallback(){
  const q=new URLSearchParams(location.search),code=q.get('code'),state=q.get('state'),error=q.get('error'); if(error){toast('Spotify connection cancelled');history.replaceState({},'',location.pathname);return;}
  if(code&&spotifyConfigOk()){if(state!==sessionStorage.getItem('cw_spotify_state')){toast('Spotify state check failed');history.replaceState({},'',location.pathname);return;}try{await exchangeSpotifyCode(code);history.replaceState({},'',location.pathname);toast('Spotify connected');await refreshSpotifyUi();}catch(e){toast(e.message);}}
  else await refreshSpotifyUi();
}
async function spotifyControl(action){
  try { if(action==='next')await spotifyApi('/me/player/next',{method:'POST'}); if(action==='prev')await spotifyApi('/me/player/previous',{method:'POST'}); if(action==='toggle'){const p=await spotifyApi('/me/player');await spotifyApi(`/me/player/${p?.is_playing?'pause':'play'}`,{method:'PUT'});} setTimeout(refreshSpotifyUi,450); }
  catch(e){toast('Open Spotify on a device, start a song, then try again');}
}

// --------------------------- Local music ---------------------------
function loadLocalFiles(files){
  localTracks.forEach(t=>URL.revokeObjectURL(t.url));
  localTracks=[...files].map(f=>({name:f.name.replace(/\.[^.]+$/,''),url:URL.createObjectURL(f)}));localIndex=0;
  if(localTracks.length){playLocal(0);toast(`${localTracks.length} local track${localTracks.length>1?'s':''} loaded`);}
}
function playLocal(index){if(!localTracks.length){toast('Choose Local Music first');return;}localIndex=(index+localTracks.length)%localTracks.length;const t=localTracks[localIndex];$('audio').src=t.url;$('audio').play().catch(()=>{});$('trackTitle').textContent=t.name;$('playTrack').textContent='⏸';}
function localToggle(){const a=$('audio');if(!localTracks.length){toast('Choose Local Music or connect Spotify');return;}if(a.paused){a.play();$('playTrack').textContent='⏸';}else{a.pause();$('playTrack').textContent='▶';}}

// UI
$('startBtn').addEventListener('click',()=>{started=true;$('loading').classList.add('hidden');['topbar','speedCard','objectiveCard','radioCard'].forEach(id=>$(id).classList.remove('hidden'));canvas.focus();toast('Sandbox loaded — drive with WASD');});
$('menuBtn').addEventListener('click',()=>$('menuPanel').classList.remove('hidden'));
$('closeMenu').addEventListener('click',()=>$('menuPanel').classList.add('hidden'));
$('resetBtn').addEventListener('click',resetCar);
$('spawnRamp').addEventListener('click',()=>spawnAhead('ramp'));
$('spawnBarrier').addEventListener('click',()=>spawnAhead('barrier'));
$('clearSpawned').addEventListener('click',clearSpawned);
$('trafficSelect').addEventListener('change',e=>setTraffic(e.target.value));
$('weatherSelect').addEventListener('change',e=>e.target.value==='live'?fetchLiveWeather():applyWeather(e.target.value));
$('timeSelect').addEventListener('change',e=>applyTime(e.target.value));
$('citySelect').addEventListener('change',()=>{const c=cities[$('citySelect').value];$('cityLabel').textContent=c.name;if($('weatherSelect').value==='live')fetchLiveWeather();});
$('spotifyBtn').addEventListener('click',()=>spotifyConnected?refreshSpotifyUi():connectSpotify());
$('localMusic').addEventListener('change',e=>loadLocalFiles(e.target.files));
$('playTrack').addEventListener('click',()=>spotifyConnected?spotifyControl('toggle'):localToggle());
$('nextTrack').addEventListener('click',()=>spotifyConnected?spotifyControl('next'):playLocal(localIndex+1));
$('prevTrack').addEventListener('click',()=>spotifyConnected?spotifyControl('prev'):playLocal(localIndex-1));
$('audio').addEventListener('ended',()=>playLocal(localIndex+1));

addEventListener('keydown',e=>{
  if(['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName))return;
  keys.add(e.code);
  if(e.code==='KeyR'){e.preventDefault();resetCar();}
  if(e.code==='KeyC'){cameraMode=(cameraMode+1)%3;toast(['Chase camera','Hood camera','Cinematic camera'][cameraMode]);}
  if(e.code==='Escape')$('menuPanel').classList.toggle('hidden');
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();
},{passive:false});
addEventListener('keyup',e=>keys.delete(e.code));
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));});

// Build world
addGround();
addRoadsAndCity();
player=createPlayerCar();
addHazards();
setTraffic('normal');
updateDamageHud();
const defaultCity=cities[cfg.DEFAULT_CITY] ? cfg.DEFAULT_CITY : 'chandigarh';
$('citySelect').value=defaultCity;$('cityLabel').textContent=cities[defaultCity].name;
$('weatherSelect').value='live';$('timeSelect').value='live';
fetchLiveWeather();
handleSpotifyCallback();

const clock=new THREE.Clock();
let accumulator=0;
function animate(){
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),.04);
  if(started){updatePlayer(dt);updateTraffic();updateHazards(dt);updateRain(dt);}
  accumulator+=dt;
  const fixed=1/60;
  while(accumulator>=fixed){world.step(fixed);accumulator-=fixed;}
  syncPhysics();
  updateCamera(dt);
  renderer.render(scene,camera);
}
animate();
