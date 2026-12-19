import {
  Viro3DObject,
  ViroAmbientLight,
  ViroAnimations,
  ViroARPlaneSelector,
  ViroARScene,
  ViroBox,
  ViroMaterials,
  ViroNode,
  ViroSphere,
} from '@reactvision/react-viro';
import { useEffect, useRef, useState } from 'react';

import { arClipName, HOLOGRAM_LOOK, LUCA_AVATAR, type ChefPose } from '@/hologram/config';

ViroMaterials.createMaterials({
  hologram: {
    lightingModel: 'Constant',
    diffuseColor: HOLOGRAM_LOOK.color,
    blendMode: 'Add',
    cullMode: 'None',
  },
  hologramRing: {
    lightingModel: 'Constant',
    diffuseColor: HOLOGRAM_LOOK.rim,
    blendMode: 'Add',
  },
  counterHighlight: {
    lightingModel: 'Constant',
    diffuseColor: 'rgba(122, 215, 255, 0.35)',
  },
});

ViroAnimations.registerAnimations({
  chefUp: { properties: { positionY: '+=0.012' }, duration: 900, easing: 'EaseInEaseOut' },
  chefDown: { properties: { positionY: '-=0.012' }, duration: 900, easing: 'EaseInEaseOut' },
  chefBob: [['chefUp', 'chefDown']],
  chefStir: { properties: { rotateY: '+=360' }, duration: 2400 },
});

/** Passed from React Native through `ViroARSceneNavigator.viroAppProps`. */
export type ARChefProps = {
  recipeId?: string;
  /** 1-based recipe step. */
  stepNumber: number;
  pose: ChefPose;
  /** Change this to clear the placement and let the user pick a surface again. */
  resetKey: number;
  onPlacedChange?: (placed: boolean) => void;
};

const SCALE_LIMITS = [0.3, 3];
// Viro gesture states: 1 start, 2 move, 3 end.
const GESTURE_START = 1;

/** Primitive stand-in, about 45 cm tall, used until Luca's GLB is configured or if it fails to load. */
function PlaceholderChef({ pose }: { pose: ChefPose }) {
  return (
    <ViroNode animation={{ name: 'chefBob', run: true, loop: true }}>
      <ViroSphere position={[0, 0.39, 0]} radius={0.032} materials={['hologram']} />
      <ViroBox position={[0, 0.44, 0]} scale={[0.06, 0.05, 0.06]} materials={['hologram']} />
      <ViroBox position={[0, 0.27, 0]} scale={[0.1, 0.14, 0.055]} materials={['hologram']} />
      <ViroBox position={[-0.025, 0.1, 0]} scale={[0.035, 0.2, 0.04]} materials={['hologram']} />
      <ViroBox position={[0.025, 0.1, 0]} scale={[0.035, 0.2, 0.04]} materials={['hologram']} />
      <ViroBox position={[-0.07, 0.27, 0.01]} scale={[0.028, 0.13, 0.03]} materials={['hologram']} />
      {/* The working arm circles when the step is a stirring one. */}
      <ViroNode position={[0.07, 0.3, 0.03]} animation={{ name: 'chefStir', run: pose === 'stir', loop: true }}>
        <ViroBox position={[0.01, -0.03, 0.03]} scale={[0.028, 0.03, 0.12]} materials={['hologram']} />
      </ViroNode>
    </ViroNode>
  );
}

/** The hologram on the counter, with pinch, twist and drag. Remount (new key) to reset its size and turn. */
function PlacedChef({ recipeId, stepNumber, pose }: Pick<ARChefProps, 'recipeId' | 'stepNumber' | 'pose'>) {
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [modelFailed, setModelFailed] = useState(false);
  // Values at the start of the current pinch or twist.
  const gestureStart = useRef({ scale: 1, rotation: 0 });
  const model = LUCA_AVATAR.model;
  const avatarScale = LUCA_AVATAR.scale * LUCA_AVATAR.arScale;

  return (
    <ViroNode
      dragType="FixedToWorld"
      onDrag={() => undefined}
      scale={[scale, scale, scale]}
      rotation={[0, rotation, 0]}
      onPinch={(state, factor) => {
        if (state === GESTURE_START) gestureStart.current.scale = scale;
        const next = gestureStart.current.scale * factor;
        setScale(Math.min(SCALE_LIMITS[1], Math.max(SCALE_LIMITS[0], next)));
      }}
      onRotate={(state, degrees) => {
        if (state === GESTURE_START) gestureStart.current.rotation = rotation;
        setRotation(gestureStart.current.rotation - degrees);
      }}>
      {/* Projection ring on the counter. */}
      <ViroSphere position={[0, 0.002, 0]} radius={0.13} scale={[1, 0.01, 1]} materials={['hologramRing']} opacity={0.5} />
      {model && !modelFailed ? (
        <Viro3DObject
          source={typeof model === 'number' ? model : { uri: model }}
          type={typeof model === 'string' && model.toLowerCase().endsWith('.gltf') ? 'GLTF' : 'GLB'}
          scale={[avatarScale, avatarScale, avatarScale]}
          rotation={[0, (LUCA_AVATAR.rotationY * 180) / Math.PI, 0]}
          materials={['hologram']}
          opacity={0.85}
          animation={{ name: arClipName(recipeId, stepNumber, pose), run: true, loop: true }}
          onError={() => setModelFailed(true)}
        />
      ) : (
        <PlaceholderChef pose={pose} />
      )}
    </ViroNode>
  );
}

/**
 * Development-build AR scene. Loaded only outside Expo Go (see ARChefExperience).
 * Detected counters are highlighted; a tap places the hologram at the touched point,
 * then pinch resizes, a two-finger twist turns, and a drag moves it across real surfaces.
 */
export function ViroChefScene(props: { sceneNavigator: { viroAppProps: ARChefProps } }) {
  const { recipeId, stepNumber, pose, resetKey, onPlacedChange } = props.sceneNavigator.viroAppProps;
  const selector = useRef<ViroARPlaneSelector>(null);

  useEffect(() => {
    selector.current?.reset();
    onPlacedChange?.(false);
    // Only a new resetKey should clear the placement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  return (
    <ViroARScene
      anchorDetectionTypes="PlanesHorizontal"
      onAnchorFound={(anchor) => selector.current?.handleAnchorFound(anchor)}
      onAnchorUpdated={(anchor) => selector.current?.handleAnchorUpdated(anchor)}
      onAnchorRemoved={(anchor) => anchor && selector.current?.handleAnchorRemoved(anchor)}>
      <ViroAmbientLight color="#ffffff" intensity={300} />
      <ViroARPlaneSelector
        ref={selector}
        alignment="HorizontalUpward"
        minHeight={0.2}
        minWidth={0.2}
        material="counterHighlight"
        hideOverlayOnSelection
        onPlaneSelected={() => onPlacedChange?.(true)}>
        <PlacedChef key={resetKey} recipeId={recipeId} stepNumber={stepNumber} pose={pose} />
      </ViroARPlaneSelector>
    </ViroARScene>
  );
}
