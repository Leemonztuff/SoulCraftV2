/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ResolvedVfxQuality, VfxPerformanceProfile, VfxQualityPreset } from './types';

const VFX_QUALITY_STORAGE_KEY = 'soulcraft_vfx_quality_v1';

export function detectLowEndHardware(isSoftwareGl = false): boolean {
  if (isSoftwareGl) return true;
  if (typeof navigator === 'undefined') return false;

  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 8;
  const mem =
    typeof (navigator as unknown as { deviceMemory?: number }).deviceMemory === 'number'
      ? (navigator as unknown as { deviceMemory?: number }).deviceMemory!
      : 8;

  if (mem <= 3) return true;
  if (isMobile && cores <= 4) return true;
  if (cores <= 2) return true;
  return false;
}

export function loadSavedVfxQualityPreset(): VfxQualityPreset {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(VFX_QUALITY_STORAGE_KEY);
    if (raw === 'auto' || raw === 'low' || raw === 'medium' || raw === 'high') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'auto';
}

export function saveVfxQualityPreset(preset: VfxQualityPreset): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VFX_QUALITY_STORAGE_KEY, preset);
  } catch {
    // Ignore storage errors
  }
}

export function resolveVfxPerformanceProfile(
  preset: VfxQualityPreset,
  isSoftwareGl = false
): VfxPerformanceProfile {
  const isLowEndHardware = detectLowEndHardware(isSoftwareGl);
  const isMobileUa =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');

  let resolved: ResolvedVfxQuality;
  if (preset === 'auto') {
    if (isLowEndHardware) {
      resolved = 'low';
    } else if (isMobileUa) {
      resolved = 'medium';
    } else {
      resolved = 'high';
    }
  } else {
    resolved = preset;
  }

  if (resolved === 'low') {
    return {
      preset,
      resolved,
      isLowEndHardware,
      atlasSize: 512,
      maxAdditiveParticles: 110,
      maxAlphaParticles: 45,
      maxRibbons: 6,
      ribbonSegments: 8,
      particleCountMultiplier: 0.42,
      pixelRatioCap: 1.0,
      enableHitStop: true,
      enableDynamicLights: false,
      enableScreenFlash: true,
      auraWispRateScale: 0.35,
    };
  }

  if (resolved === 'medium') {
    return {
      preset,
      resolved,
      isLowEndHardware,
      atlasSize: 512,
      maxAdditiveParticles: 240,
      maxAlphaParticles: 90,
      maxRibbons: 14,
      ribbonSegments: 14,
      particleCountMultiplier: 0.72,
      pixelRatioCap: 1.5,
      enableHitStop: true,
      enableDynamicLights: true,
      enableScreenFlash: true,
      auraWispRateScale: 0.65,
    };
  }

  return {
    preset,
    resolved,
    isLowEndHardware,
    atlasSize: 1024,
    maxAdditiveParticles: 420,
    maxAlphaParticles: 160,
    maxRibbons: 24,
    ribbonSegments: 18,
    particleCountMultiplier: 1.0,
    pixelRatioCap: 2.0,
    enableHitStop: true,
    enableDynamicLights: true,
    enableScreenFlash: true,
    auraWispRateScale: 1.0,
  };
}
