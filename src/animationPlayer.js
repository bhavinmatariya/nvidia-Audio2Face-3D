/**
 * Animation Player Module
 * 
 * Handles updating morph targets (blendshapes) on the 3D face model
 * based on animation frame data and optional emotion scaling.
 */

import { findFrameAtTime } from './csvParser.js';

export class AnimationPlayer {
    constructor() {
        this.mesh = null; // The face mesh with morph targets
        this.morphTargetDictionary = {}; // Maps blendshape names to indices
        this.animationFrames = [];
        this.emotionFrames = null;
        this.currentTime = 0;
        this._loggedMisses = null; // Track logged missing blendshapes
    }
    
    /**
     * Initialize with the face mesh
     * Scans for morph targets and builds a dictionary
     */
    initialize(mesh) {
        this.mesh = mesh;
        
        // CRITICAL: Ensure material has morph targets enabled (set once during initialization)
        if (mesh.material) {
            if (mesh.material.morphTargets === false || mesh.material.morphTargets === undefined) {
                mesh.material.morphTargets = true;
                console.log('✓ Enabled morphTargets on material');
            }
        }
        
        // Ensure morphTargetInfluences is initialized
        if (mesh.geometry && mesh.geometry.morphAttributes && mesh.geometry.morphAttributes.position) {
            const morphCount = mesh.geometry.morphAttributes.position.length;
            if (!mesh.morphTargetInfluences || mesh.morphTargetInfluences.length !== morphCount) {
                mesh.morphTargetInfluences = new Array(morphCount).fill(0);
                console.log(`✓ Initialized morphTargetInfluences array with ${morphCount} entries`);
            }
        }
        
        if (!mesh.morphTargetDictionary || Object.keys(mesh.morphTargetDictionary).length === 0) {
            // Build morph target dictionary from morphTargetInfluences array
            this.buildMorphTargetDictionary();
        } else {
            // Use existing dictionary if available
            this.morphTargetDictionary = mesh.morphTargetDictionary;
        }
        
        console.log('Animation Player initialized');
        console.log('Available morph targets:', Object.keys(this.morphTargetDictionary).slice(0, 20), '...');
    }
    
    /**
     * Build morph target dictionary by matching names
     * GLB models typically store morph targets with their names
     */
    buildMorphTargetDictionary() {
        console.log('Building morph target dictionary...');
        console.log('Mesh:', this.mesh.name);
        
        // Check geometry.morphAttributes (where morph targets are actually stored)
        if (this.mesh.geometry && this.mesh.geometry.morphAttributes) {
            const positionAttributes = this.mesh.geometry.morphAttributes.position;
            if (positionAttributes && positionAttributes.length > 0) {
                const actualCount = positionAttributes.length;
                console.log(`Found ${actualCount} morph attributes in geometry`);
                
                // Initialize morphTargetInfluences if not present or wrong size
                if (!this.mesh.morphTargetInfluences || this.mesh.morphTargetInfluences.length !== actualCount) {
                    this.mesh.morphTargetInfluences = new Array(actualCount).fill(0);
                    console.log('Initialized morphTargetInfluences array');
                }
                
                // Try to get names from attributes
                positionAttributes.forEach((attr, index) => {
                    let name = `morphTarget_${index}`;
                    
                    // Try various ways to get the name
                    if (attr.name) {
                        name = attr.name;
                    }
                    
                    // Store with original name
                    this.morphTargetDictionary[name] = index;
                    
                    // Also store lowercase version for matching
                    this.morphTargetDictionary[name.toLowerCase()] = index;
                    
                    // Store numeric index as fallback
                    this.morphTargetDictionary[index] = index;
                    
                    if (index < 10 || name !== `morphTarget_${index}`) {
                        console.log(`  [${index}]: "${name}"`);
                    }
                });
            }
        }
        
        // If we still don't have names but have morphTargetInfluences, create index-based mapping
        // This is common for FBX models where morph targets don't have explicit names
        if (Object.keys(this.morphTargetDictionary).length === 0 && this.mesh.morphTargetInfluences) {
            const influencesCount = this.mesh.morphTargetInfluences.length;
            console.warn(`No morph target names found. Using index-based matching (${influencesCount} targets)`);
            console.warn(`CSV column order will map to morph target indices (CSV[0] → morph[0], CSV[1] → morph[1], etc.)`);
            
            // Create index-based mapping
            for (let i = 0; i < influencesCount; i++) {
                this.morphTargetDictionary[i] = i;
            }
            
            // Also create a mapping from CSV column names to indices (for index-based matching)
            if (this.animationFrames.length > 0) {
                const csvColumns = Object.keys(this.animationFrames[0].weights);
                csvColumns.forEach((colName, index) => {
                    if (index < influencesCount) {
                        // Map CSV column name to morph target index
                        this.morphTargetDictionary[colName] = index;
                        this.morphTargetDictionary[colName.toLowerCase()] = index;
                    }
                });
                console.log(`Created index mapping for first ${Math.min(csvColumns.length, influencesCount)} CSV columns`);
            }
        }
        
        console.log(`Built dictionary with ${Object.keys(this.morphTargetDictionary).length} entries`);
    }
    
    /**
     * Set animation frames
     */
    setAnimationFrames(frames) {
        this.animationFrames = frames;
        console.log(`Animation frames loaded: ${frames.length}`);
    }
    
    /**
     * Set emotion frames (optional)
     */
    setEmotionFrames(frames) {
        this.emotionFrames = frames;
        if (frames) {
            console.log(`Emotion frames loaded: ${frames.length}`);
        }
    }
    
    /**
     * Update animation at a specific time
     */
    update(time) {
        if (!this.mesh || this.animationFrames.length === 0) {
            return;
        }
        
        this.currentTime = time;
        
        // Find the closest animation frame
        const frame = findFrameAtTime(this.animationFrames, time);
        if (!frame) return;
        
        // Find emotion data if available
        let emotionScale = 1.0;
        let emotionData = null;
        if (this.emotionFrames && this.emotionFrames.length > 0) {
            const emotionFrame = findFrameAtTime(this.emotionFrames, time);
            if (emotionFrame) {
                emotionData = emotionFrame.emotions;
                // Optional: use emotion intensity to scale expressions
                // For example, boost smile if joy is high
                if (emotionData.joy !== undefined) {
                    emotionScale = 1.0 + emotionData.joy * 0.3; // Boost expressions by up to 30%
                }
            }
        }
        
        // Apply blendshape weights to morph targets
        this.applyWeights(frame.weights, emotionScale, emotionData);
    }
    
    /**
     * Apply weights to morph targets
     */
    applyWeights(weights, emotionScale = 1.0, emotionData = null) {
        if (!this.mesh || !this.mesh.morphTargetInfluences) {
            console.warn('Cannot apply weights - mesh or morphTargetInfluences missing');
            return;
        }
        
        if (!this.mesh.morphTargetInfluences || this.mesh.morphTargetInfluences.length === 0) {
            console.warn('morphTargetInfluences array is empty');
            return;
        }
        
        // Reset all morph targets
        for (let i = 0; i < this.mesh.morphTargetInfluences.length; i++) {
            this.mesh.morphTargetInfluences[i] = 0;
        }
        
        let appliedCount = 0;
        let missedCount = 0;
        
        // Apply weights from CSV
        Object.keys(weights).forEach((blendshapeName) => {
            let value = weights[blendshapeName];
            
            // Apply emotion scaling if provided
            value *= emotionScale;
            
            // Clamp value between 0 and 1
            value = Math.max(0, Math.min(1, value));
            
            // Find morph target index by name
            const index = this.findMorphTargetIndex(blendshapeName);
            
            if (index !== -1 && index < this.mesh.morphTargetInfluences.length) {
                const oldValue = this.mesh.morphTargetInfluences[index];
                this.mesh.morphTargetInfluences[index] = value;
                
                // Debug: Log first few important blendshapes being applied
                const importantBlendshapes = ['EyeBlink', 'JawOpen', 'Mouth', 'Brow'];
                const isImportant = importantBlendshapes.some(imp => blendshapeName.includes(imp));
                if (isImportant && Math.abs(value - oldValue) > 0.01 && appliedCount < 5) {
                    console.log(`  ✓ Applied "${blendshapeName}" → index [${index}] = ${value.toFixed(3)}`);
                }
                
                appliedCount++;
            } else {
                missedCount++;
                // Only log misses for important blendshapes (skip tongue/head movements if model doesn't have them)
                const importantBlendshapes = [
                    'EyeBlink', 'Mouth', 'Brow', 'Cheek', 'Jaw', 'EyeLook', 'EyeSquint', 'EyeWide'
                ];
                const isImportant = importantBlendshapes.some(important => blendshapeName.includes(important));
                
                // Log first few important misses
                if (isImportant && !this._loggedMisses) {
                    this._loggedMisses = new Set();
                }
                if (isImportant && !this._loggedMisses.has(blendshapeName) && this._loggedMisses.size < 5) {
                    this._loggedMisses.add(blendshapeName);
                    console.warn(`⚠️  Morph target not found: "${blendshapeName}"`);
                }
                // Note: Tongue/Head movements might not be in the model - this is normal
            }
        });
        
        // Log summary every second to avoid spam
        const matchRate = appliedCount / (appliedCount + missedCount);
        if (Math.floor(this.currentTime) !== Math.floor(this.currentTime - 0.1)) { // Once per second
            if (appliedCount > 0 || missedCount > 0) {
                const emoji = matchRate > 0.7 ? '✅' : matchRate > 0.5 ? '⚠️' : '❌';
                console.log(`${emoji} Applied ${appliedCount}/${appliedCount + missedCount} blendshapes (${(matchRate * 100).toFixed(1)}% matched)`);
                if (matchRate < 0.8 && missedCount > 0) {
                    console.log(`   Note: ${missedCount} blendshapes missing (likely Tongue/Head movements not in model)`);
                }
            }
        }
        
        // Three.js automatically uses morphTargetInfluences array for rendering
        // We just need to ensure the material supports morph targets (done during initialization)
    }
    
    /**
     * Find morph target index by name
     * Handles case-insensitive matching and common variations
     */
    findMorphTargetIndex(blendshapeName) {
        // Direct match (includes index-based mappings created during initialization)
        if (this.morphTargetDictionary[blendshapeName] !== undefined) {
            return this.morphTargetDictionary[blendshapeName];
        }
        
        // Case-insensitive match
        const lowerName = blendshapeName.toLowerCase();
        if (this.morphTargetDictionary[lowerName] !== undefined) {
            return this.morphTargetDictionary[lowerName];
        }
        
        // Try to match by stripping common prefixes/suffixes
        let normalizedName = blendshapeName.replace(/^(ARKit|BS_|blendShape_)/i, '');
        for (const [name, index] of Object.entries(this.morphTargetDictionary)) {
            const normalizedDictName = name.replace(/^(ARKit|BS_|blendShape_)/i, '');
            if (normalizedDictName.toLowerCase() === normalizedName.toLowerCase()) {
                this.morphTargetDictionary[blendshapeName] = index;
                return index;
            }
        }
        
        // Try partial name matching with better handling of Left/Right
        const normalizedBlendName = blendshapeName.toLowerCase()
            .replace(/[_\s-]/g, '')
            .replace(/left/g, 'l')
            .replace(/right/g, 'r');
            
        for (const [name, index] of Object.entries(this.morphTargetDictionary)) {
            const normalizedDictName = name.toLowerCase()
                .replace(/[_\s-]/g, '')
                .replace(/left/g, 'l')
                .replace(/right/g, 'r');
                
            if (normalizedDictName === normalizedBlendName) {
                this.morphTargetDictionary[blendshapeName] = index;
                return index;
            }
            
            if (normalizedDictName.includes(normalizedBlendName) || normalizedBlendName.includes(normalizedDictName)) {
                if (Math.min(normalizedDictName.length, normalizedBlendName.length) >= 4) {
                    this.morphTargetDictionary[blendshapeName] = index;
                    return index;
                }
            }
        }
        
        // PRIMARY METHOD: Index-based matching for FBX models
        // CSV column order = morph target index (CSV column 0 → morph target 0)
        if (this.animationFrames.length > 0 && this.mesh.morphTargetInfluences) {
            const allBlendshapeNames = Object.keys(this.animationFrames[0].weights);
            const csvIndex = allBlendshapeNames.indexOf(blendshapeName);
            
            // Match first N blendshapes where N = number of morph targets in model
            if (csvIndex !== -1 && csvIndex < this.mesh.morphTargetInfluences.length) {
                this.morphTargetDictionary[blendshapeName] = csvIndex;
                this.morphTargetDictionary[blendshapeName.toLowerCase()] = csvIndex;
                return csvIndex;
            }
        }
        
        return -1;
    }
    
    /**
     * Reset animation to initial state
     */
    reset() {
        if (this.mesh && this.mesh.morphTargetInfluences) {
            for (let i = 0; i < this.mesh.morphTargetInfluences.length; i++) {
                this.mesh.morphTargetInfluences[i] = 0;
            }
        }
        this.currentTime = 0;
    }
}

