import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Stars, Float, Sparkles } from '@react-three/drei';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { CameraMode, Color, Quality } from './types';

const squarePosition = (square: string): [number, number, number] => [square.charCodeAt(0) - 97 - 3.5, 0.48, 8 - Number(square[1]) - 3.5];

function CameraRig({ mode, color }: { mode: CameraMode; color: Color }) {
  const { camera } = useThree();
  const controls = useRef<any>(null);
  useEffect(() => {
    const side = color === 'w' ? 1 : -1;
    const positions = { strategic: [0, 8.7, 10.5 * side], top: [0, 14, 0.01 * side], cinematic: [10 * side, 5.4, 8 * side] };
    camera.position.set(...positions[mode] as [number, number, number]);
    camera.lookAt(0, 0, 0);
    controls.current?.target.set(0, 0, 0);
    controls.current?.update();
  }, [mode, color, camera]);
  return <OrbitControls ref={controls} enablePan={false} minDistance={7} maxDistance={20} maxPolarAngle={Math.PI / 2.05} minPolarAngle={0.01} />;
}

function RuneRing({ radius = 4.8 }: { radius?: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => { if (ref.current) ref.current.rotation.z += delta * 0.035; });
  return <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.37, 0]}><torusGeometry args={[radius, 0.025, 8, 96]} /><meshBasicMaterial color="#d3ad5b" transparent opacity={0.48} /></mesh>;
}

function Temple({ quality }: { quality: Quality }) {
  const pillars = [[-7, -6], [7, -6], [-7, 6], [7, 6], [-10, 0], [10, 0]];
  return <group>
    <Stars radius={75} depth={35} count={quality === 'high' ? 2200 : 700} factor={3} fade speed={0.25} />
    <Sparkles count={quality === 'high' ? 130 : 35} scale={18} size={2.2} speed={0.2} color="#e9c677" />
    <Float speed={0.7} floatIntensity={0.3} rotationIntensity={0.05}>
      <mesh position={[0, -2.25, 0]} rotation={[0, 0, Math.PI]}><coneGeometry args={[2.25, 3.6, 6]} /><meshStandardMaterial color="#354b72" emissive="#4c75ac" emissiveIntensity={0.65} metalness={0.55} roughness={0.25} /></mesh>
      <pointLight position={[0, -1.5, 0]} intensity={25} color="#719cdc" distance={9} />
    </Float>
    <RuneRing />
    {pillars.map(([x, z], i) => <group key={i} position={[x, -1.4, z]}>
      <mesh><cylinderGeometry args={[0.52, 0.7, 7.8, 8]} /><meshStandardMaterial color="#676577" roughness={0.88} /></mesh>
      <mesh position={[0, 4, 0]}><boxGeometry args={[1.5, 0.35, 1.5]} /><meshStandardMaterial color="#777383" roughness={0.8} /></mesh>
      <mesh position={[0, -3.9, 0]}><boxGeometry args={[1.65, 0.4, 1.65]} /><meshStandardMaterial color="#565464" /></mesh>
    </group>)}
    <mesh position={[-9, 7, -16]}><sphereGeometry args={[3.1, 32, 32]} /><meshBasicMaterial color="#bbc9e8" /></mesh>
    <mesh position={[12, 3, -23]}><sphereGeometry args={[5.3, 32, 32]} /><meshBasicMaterial color="#565074" /></mesh>
  </group>;
}

function PieceModel({ type, color }: { type: PieceSymbol; color: Color }) {
  const light = color === 'w';
  const main = light ? '#e7dfca' : '#211c30';
  const accent = light ? '#d5ae59' : '#9a55c9';
  const metal = <meshStandardMaterial color={main} metalness={0.72} roughness={0.24} />;
  const glow = <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.45} metalness={0.8} roughness={0.25} />;
  const heights: Record<PieceSymbol, number> = { p: 1.05, r: 1.35, n: 1.45, b: 1.65, q: 1.95, k: 2.05 };
  return <group scale={0.66}>
    <mesh position={[0, 0.1, 0]} castShadow><cylinderGeometry args={[0.39, 0.47, 0.2, 20]} />{metal}</mesh>
    <mesh position={[0, 0.27, 0]} castShadow><cylinderGeometry args={[0.28, 0.36, 0.18, 20]} />{glow}</mesh>
    <mesh position={[0, heights[type] * 0.39, 0]} castShadow><cylinderGeometry args={[type === 'p' ? 0.18 : 0.23, 0.29, heights[type] * 0.6, 16]} />{metal}</mesh>
    {type === 'p' && <><mesh position={[0, 0.92, 0]} castShadow><sphereGeometry args={[0.25, 16, 16]} />{metal}</mesh><mesh position={[0, 0.78, 0.16]} rotation={[0.4, 0, 0]}><boxGeometry args={[0.32, 0.42, 0.1]} />{glow}</mesh></>}
    {type === 'r' && <group position={[0, 1.13, 0]}><mesh castShadow><cylinderGeometry args={[0.38, 0.3, 0.35, 8]} />{metal}</mesh>{[0, 1, 2, 3].map(i => <mesh key={i} position={[Math.cos(i * Math.PI / 2) * 0.27, 0.25, Math.sin(i * Math.PI / 2) * 0.27]}><boxGeometry args={[0.2, 0.3, 0.2]} />{glow}</mesh>)}</group>}
    {type === 'n' && <group position={[0, 1.03, 0]} rotation={[0, light ? Math.PI : 0, -0.25]}><mesh castShadow><boxGeometry args={[0.42, 0.8, 0.35]} />{metal}</mesh><mesh position={[0, 0.35, 0.24]} rotation={[0.5, 0, 0]}><boxGeometry args={[0.36, 0.3, 0.65]} />{metal}</mesh><mesh position={[0, 0.48, 0.18]}><coneGeometry args={[0.12, 0.45, 5]} />{glow}</mesh></group>}
    {type === 'b' && <group position={[0, 1.37, 0]}><mesh castShadow><sphereGeometry args={[0.29, 16, 16]} />{metal}</mesh><mesh position={[0, 0.32, 0]}><coneGeometry args={[0.12, 0.55, 6]} />{glow}</mesh><mesh rotation={[0, 0, 0.65]}><boxGeometry args={[0.06, 0.6, 0.35]} />{glow}</mesh></group>}
    {type === 'q' && <group position={[0, 1.55, 0]}><mesh><sphereGeometry args={[0.25, 16, 16]} />{metal}</mesh>{[0, 1, 2, 3, 4].map(i => <mesh key={i} position={[Math.cos(i * 1.256) * 0.27, 0.2, Math.sin(i * 1.256) * 0.27]}><coneGeometry args={[0.09, 0.55, 5]} />{glow}</mesh>)}<mesh position={[0, 0.55, 0]}><octahedronGeometry args={[0.14]} />{glow}</mesh></group>}
    {type === 'k' && <group position={[0, 1.55, 0]}><mesh><boxGeometry args={[0.16, 0.85, 0.16]} />{glow}</mesh><mesh position={[0, 0.18, 0]}><boxGeometry args={[0.65, 0.16, 0.16]} />{glow}</mesh><mesh position={[0, -0.25, 0]}><sphereGeometry args={[0.3, 16, 16]} />{metal}</mesh></group>}
  </group>;
}

function Piece({ square, type, color, selected, onSelect }: { square: string; type: PieceSymbol; color: Color; selected: boolean; onSelect: () => void }) {
  const group = useRef<THREE.Group>(null);
  const target = useMemo(() => new THREE.Vector3(...squarePosition(square)), [square]);
  useFrame((state, delta) => {
    if (!group.current) return;
    group.current.position.lerp(target, Math.min(1, delta * 9));
    group.current.position.y = THREE.MathUtils.lerp(group.current.position.y, selected ? 0.9 : 0.48, delta * 8);
    if (selected) group.current.rotation.y = Math.sin(state.clock.elapsedTime * 2) * 0.08;
  });
  return <group ref={group} position={squarePosition(square)} onClick={e => { e.stopPropagation(); onSelect(); }}>
    {selected && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.42, 0]}><ringGeometry args={[0.45, 0.57, 32]} /><meshBasicMaterial color="#f4cd75" transparent opacity={0.85} side={THREE.DoubleSide} /></mesh>}
    <PieceModel type={type} color={color} />
  </group>;
}

export default function ChessScene({ game, selected, legalTargets, onSquare, cameraMode, playerColor, quality }: {
  game: Chess; selected: Square | null; legalTargets: Square[]; onSquare: (square: Square) => void;
  cameraMode: CameraMode; playerColor: Color; quality: Quality;
}) {
  const pieces = game.board().flatMap(row => row).filter(Boolean) as { square: Square; type: PieceSymbol; color: Color }[];
  const squares = Array.from({ length: 64 }, (_, i) => `${String.fromCharCode(97 + i % 8)}${8 - Math.floor(i / 8)}` as Square);
  return <Canvas shadows={quality === 'high'} dpr={quality === 'high' ? [1, 1.7] : 1} gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }} camera={{ position: [0, 8.7, 10.5], fov: 42 }}>
    <color attach="background" args={['#080914']} />
    <fog attach="fog" args={['#101121', 18, 55]} />
    <ambientLight intensity={0.65} color="#8b91bd" />
    <directionalLight position={[-4, 10, 5]} intensity={3.2} color="#ffe2ac" castShadow={quality === 'high'} shadow-mapSize={[1024, 1024]} />
    <pointLight position={[6, 3, -5]} intensity={28} color="#7043b5" />
    <Suspense fallback={null}><Temple quality={quality} /></Suspense>
    <group>
      <mesh position={[0, 0.04, 0]} receiveShadow><boxGeometry args={[9.2, 0.7, 9.2]} /><meshStandardMaterial color="#272431" metalness={0.72} roughness={0.3} /></mesh>
      <mesh position={[0, 0.38, 0]}><boxGeometry args={[8.65, 0.12, 8.65]} /><meshStandardMaterial color="#b38a42" metalness={0.85} roughness={0.28} /></mesh>
      {squares.map(square => {
        const [x, , z] = squarePosition(square);
        const dark = (square.charCodeAt(0) - 97 + Number(square[1])) % 2 === 0;
        const legal = legalTargets.includes(square);
        return <mesh key={square} position={[x, 0.47, z]} receiveShadow onClick={e => { e.stopPropagation(); onSquare(square); }}>
          <boxGeometry args={[0.985, 0.13, 0.985]} />
          <meshStandardMaterial color={legal ? (game.get(square) ? '#9a4f68' : '#5b8b87') : dark ? '#242332' : '#c9c2ae'} emissive={legal ? '#4b9c8d' : '#000000'} emissiveIntensity={legal ? 0.65 : 0} metalness={dark ? 0.65 : 0.25} roughness={dark ? 0.24 : 0.48} />
        </mesh>;
      })}
      {pieces.map(p => <Piece key={p.square} square={p.square} type={p.type} color={p.color} selected={selected === p.square} onSelect={() => onSquare(p.square)} />)}
    </group>
    <CameraRig mode={cameraMode} color={playerColor} />
  </Canvas>;
}
