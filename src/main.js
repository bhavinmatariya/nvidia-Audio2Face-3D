/**
 * Main Entry Point
 * 
 * Sets up Three.js scene, loads the 3D face model,
 * initializes animation player, audio sync, and UI controls.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { parseAnimationFrames, parseEmotionOutput } from './csvParser.js';
import { AudioSync } from './audioSync.js';
import { AnimationPlayer } from './animationPlayer.js';

// Global state
let scene, camera, renderer, controls;
let faceMesh = null;
let animationPlayer = null;
let audioSync = null;
let isInitialized = false;

// UI elements
let playBtn, pauseBtn, resetBtn, progressBar, progressFill, timeDisplay, statusDiv;

/**
 * Initialize Three.js scene
 */
function initScene() {
    // Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a0a);
    
    // Camera
    camera = new THREE.PerspectiveCamera(
        50,
        window.innerWidth / window.innerHeight,
        0.01,  // Closer near plane for better visibility
        100
    );
    camera.position.set(0, 0, 1.5); // Start closer, will adjust when model loads
    
    // Renderer
    renderer = new THREE.WebGLRenderer({ 
        antialias: true,
        canvas: document.querySelector('canvas') || document.createElement('canvas')
    });
    
    // If canvas doesn't exist, create it
    if (!document.querySelector('canvas')) {
        const container = document.getElementById('canvas-container');
        container.appendChild(renderer.domElement);
    }
    
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    
    // OrbitControls for camera interaction
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 1;
    controls.maxDistance = 10;
    controls.target.set(0, 1.6, 0); // Look at face center
    
    // Lighting - increased brightness to ensure visibility
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.0);
    scene.add(ambientLight);
    
    const directionalLight1 = new THREE.DirectionalLight(0xffffff, 1.0);
    directionalLight1.position.set(2, 3, 2);
    directionalLight1.castShadow = true;
    scene.add(directionalLight1);
    
    const directionalLight2 = new THREE.DirectionalLight(0xffffff, 0.6);
    directionalLight2.position.set(-2, 1, -2);
    scene.add(directionalLight2);
    
    // Add a subtle rim light
    const rimLight = new THREE.DirectionalLight(0x4a90e2, 0.4);
    rimLight.position.set(0, 2, -3);
    scene.add(rimLight);
    
    // Add a test sphere to verify rendering works
    const testGeometry = new THREE.SphereGeometry(0.05, 16, 16);
    const testMaterial = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    const testSphere = new THREE.Mesh(testGeometry, testMaterial);
    testSphere.position.set(0, 0, 0);
    scene.add(testSphere);
    console.log('✓ Test sphere added to verify rendering');
    
    // Handle window resize
    window.addEventListener('resize', onWindowResize);
}

/**
 * Load 3D face model (GLB or FBX)
 */
async function loadFaceModel() {
    return new Promise((resolve, reject) => {
        // Try GLB first (preferred - better morph target support), then FBX
        loadGLB()
            .then(resolve)
            .catch((error) => {
                if (error.message.includes('no morph targets')) {
                    console.log('GLB has no morph targets - falling back to FBX model...');
                } else {
                    console.log('GLB not found or failed, trying FBX...');
                }
                console.log('Using FBX model: metaHumanHead_52shapekeys_01.fbx (has 51 morph targets)');
                loadFBX()
                    .then(resolve)
                    .catch((fbxError) => {
                        reject(new Error('Neither face.glb (with morph targets) nor face.fbx found. See docs/RECOMMENDED_MODEL.md'));
                    });
            });
    });
}

/**
 * Load GLB model
 */
async function loadGLB() {
    return new Promise((resolve, reject) => {
        const loader = new GLTFLoader();
        
        loader.load(
            '/face.glb',
            (gltf) => {
                console.log('✓ GLB model loaded:', gltf);
                
                // Find the face mesh with morph targets
                // Prioritize head mesh, check for morph targets in geometry
                let foundMesh = null;
                let headMesh = null;
                const allMeshes = [];
                
                gltf.scene.traverse((child) => {
                    if (child.isMesh) {
                        allMeshes.push(child);
                        const morphCount = child.morphTargetInfluences?.length || 
                                           child.geometry?.morphAttributes?.position?.length || 0;
                        
                        console.log('Found mesh:', child.name, `(${morphCount} morph targets)`);
                        
                        // Prioritize head mesh
                        if (child.name && child.name.toLowerCase().includes('head')) {
                            if (!headMesh || morphCount > (headMesh.morphTargetInfluences?.length || 0)) {
                                headMesh = child;
                                console.log('✓ Found HEAD mesh:', child.name);
                            }
                        }
                        
                        // Check for morph targets
                        if (morphCount > 0) {
                            if (!foundMesh || morphCount > (foundMesh.morphTargetInfluences?.length || 0)) {
                                foundMesh = child;
                                console.log('✓ Candidate face mesh:', child.name);
                            }
                        }
                    }
                });
                
                // Use head mesh if found, otherwise use mesh with most morph targets
                if (headMesh) {
                    foundMesh = headMesh;
                    console.log('Using HEAD mesh as primary:', headMesh.name);
                } else if (!foundMesh && allMeshes.length > 0) {
                    foundMesh = allMeshes[0];
                    console.log('Using first mesh found:', foundMesh.name);
                }
                
                if (!foundMesh) {
                    reject(new Error('No mesh found in GLB file'));
                    return;
                }
                
                // Check if mesh has morph targets
                const morphCount = foundMesh.morphTargetInfluences?.length || 
                                   foundMesh.geometry?.morphAttributes?.position?.length || 0;
                
                if (morphCount === 0) {
                    console.error('❌ WARNING: This GLB model has NO morph targets!');
                    console.error('Model name:', foundMesh.name);
                    console.error('Falling back to FBX model which has morph targets...\n');
                    
                    // Reject and fall back to FBX
                    reject(new Error('GLB has no morph targets - using FBX instead'));
                    return;
                }
                
                // Initialize morphTargetInfluences if needed (for GLB files)
                if (foundMesh.geometry?.morphAttributes?.position) {
                    const attrCount = foundMesh.geometry.morphAttributes.position.length;
                    if (!foundMesh.morphTargetInfluences || foundMesh.morphTargetInfluences.length !== attrCount) {
                        foundMesh.morphTargetInfluences = new Array(attrCount).fill(0);
                        console.log(`Initialized morphTargetInfluences array with ${attrCount} slots`);
                    }
                } else if (morphCount === 0) {
                    // Even if no morph attributes, create empty array so animation doesn't crash
                    foundMesh.morphTargetInfluences = [];
                }
                
                // Log morph target info
                if (foundMesh.geometry?.morphAttributes?.position) {
                    console.log('\n=== GLB Morph Target Info ===');
                    const morphNames = [];
                    foundMesh.geometry.morphAttributes.position.forEach((attr, i) => {
                        const name = attr.name || `unnamed_${i}`;
                        morphNames.push(name);
                        if (i < 10 || name !== `unnamed_${i}`) {
                            console.log(`  [${i}]: "${name}"`);
                        }
                    });
                    console.log(`Total: ${foundMesh.geometry.morphAttributes.position.length} morph targets`);
                    const hasLeft = morphNames.some(n => n.toLowerCase().includes('left') || n.toLowerCase().includes('l'));
                    const hasRight = morphNames.some(n => n.toLowerCase().includes('right') || n.toLowerCase().includes('r'));
                    console.log(`  Left side blendshapes: ${hasLeft ? '✅' : '❌'}`);
                    console.log(`  Right side blendshapes: ${hasRight ? '✅' : '❌'}`);
                    console.log('================================\n');
                }
                
                // Ensure material is visible and supports morph targets
                if (foundMesh.material) {
                    foundMesh.material.side = THREE.DoubleSide;
                    // CRITICAL: Enable morph targets on material
                    foundMesh.material.morphTargets = true;
                    foundMesh.material.morphNormals = false; // Usually not needed
                    console.log('Material configured with morph targets enabled');
                } else {
                    foundMesh.material = new THREE.MeshStandardMaterial({ 
                        color: 0xcccccc,
                        side: THREE.DoubleSide,
                        morphTargets: true, // CRITICAL: Enable morph targets
                        morphNormals: false
                    });
                    console.log('Added default material with morph targets enabled');
                }
                
                faceMesh = foundMesh;
                scene.add(gltf.scene);
                
                console.log('✓ GLB model added to scene');
                
                // Center and scale the model
                const box = new THREE.Box3().setFromObject(gltf.scene);
                const center = box.getCenter(new THREE.Vector3());
                const size = box.getSize(new THREE.Vector3());
                
                // Reset position first
                gltf.scene.position.set(0, 0, 0);
                
                // Center the model
                gltf.scene.position.set(-center.x, -center.y, -center.z);
                
                // Scale to reasonable size
                const maxDimension = Math.max(size.x, size.y, size.z);
                let scale = 1.0;
                if (maxDimension > 1.0) {
                    scale = 1.0 / maxDimension;
                } else if (maxDimension < 0.1) {
                    scale = 1.0 / maxDimension;
                }
                
                if (scale !== 1.0) {
                    gltf.scene.scale.multiplyScalar(scale);
                    console.log(`Scaled model by ${scale.toFixed(2)}`);
                }
                
                // Update bounding box after scaling
                box.setFromObject(gltf.scene);
                const newCenter = box.getCenter(new THREE.Vector3());
                
                // Adjust camera to look at model
                camera.position.set(0, 0, 1.5);
                camera.lookAt(newCenter);
                controls.target.copy(newCenter);
                controls.update();
                
                // Remove test sphere if present
                const testSphere = scene.children.find(child => child.isMesh && child.material?.color?.getHex() === 0xff0000);
                if (testSphere) {
                    scene.remove(testSphere);
                    console.log('✓ Test sphere removed');
                }
                
                resolve();
            },
            (progress) => {
                const percent = (progress.loaded / progress.total) * 100;
                console.log(`Loading model: ${percent.toFixed(1)}%`);
                updateStatus(`Loading model: ${percent.toFixed(0)}%`);
            },
            (error) => {
                console.error('GLB load error:', error);
                reject(new Error(`Failed to load GLB model: ${error.message || 'File not found or invalid'}`));
            }
        );
    });
}

/**
 * Load FBX model
 */
async function loadFBX() {
    return new Promise((resolve, reject) => {
        const loader = new FBXLoader();
        
        // Try common FBX filenames (GLB is preferred, but check FBX if GLB not found)
        const fbxFiles = [
            '/jake_jill_face_model.fbx',  // Jake Jill Face model (new)
        ];
        
        let attemptIndex = 0;
        
        const tryLoad = (url) => {
            loader.load(
                url,
                (fbx) => {
                    console.log('FBX model loaded:', fbx);
                    console.log('FBX children:', fbx.children);
                    
                    // Find ALL meshes with morph targets (head, eyes, teeth)
                    // We'll use the head as primary, but store all meshes for complete animation
                    let foundMesh = null;
                    let headMesh = null;
                    const allMeshes = [];
                    const meshesByType = {
                        head: [],
                        eye: [],
                        teeth: [],
                        other: []
                    };
                    
                    fbx.traverse((child) => {
                        if (child.isMesh) {
                            allMeshes.push(child);
                            const morphCount = child.morphTargetInfluences?.length || 
                                               child.geometry?.morphAttributes?.position?.length || 0;
                            
                            console.log('Found mesh:', child.name, `(${morphCount} morph targets)`);
                            
                            // Initialize morphTargetInfluences if needed
                            if (child.geometry?.morphAttributes?.position && 
                                (!child.morphTargetInfluences || child.morphTargetInfluences.length !== morphCount)) {
                                child.morphTargetInfluences = new Array(morphCount).fill(0);
                            }
                            
                            // Categorize meshes
                            const name = child.name.toLowerCase();
                            if (name.includes('head')) {
                                meshesByType.head.push(child);
                                if (!headMesh || morphCount > (headMesh.morphTargetInfluences?.length || 0)) {
                                    headMesh = child;
                                }
                            } else if (name.includes('eye')) {
                                meshesByType.eye.push(child);
                            } else if (name.includes('teeth')) {
                                meshesByType.teeth.push(child);
                            } else {
                                meshesByType.other.push(child);
                            }
                            
                            // Find mesh with most morph targets as fallback
                            if (morphCount > 0) {
                                if (!foundMesh || morphCount > (foundMesh.morphTargetInfluences?.length || 0)) {
                                    foundMesh = child;
                                }
                            }
                        }
                    });
                    
                    console.log('\n=== FBX Mesh Summary ===');
                    console.log(`Total meshes: ${allMeshes.length}`);
                    console.log(`Head meshes: ${meshesByType.head.length}`);
                    console.log(`Eye meshes: ${meshesByType.eye.length}`);
                    console.log(`Teeth meshes: ${meshesByType.teeth.length}`);
                    
                    // Use head mesh if found, otherwise use mesh with most morph targets
                    if (headMesh) {
                        foundMesh = headMesh;
                        console.log('✓ Using HEAD mesh as primary:', headMesh.name, `(${headMesh.morphTargetInfluences?.length || 0} morph targets)`);
                        console.log('⚠️  Note: This is lod0 (low quality) - pixelation expected');
                        console.log('   For better quality, you need a non-lod0 version of the model');
                    } else if (!foundMesh && allMeshes.length > 0) {
                        foundMesh = allMeshes[0];
                        console.log('Using first mesh found:', foundMesh.name);
                        // Check if we need to enable morph targets
                        if (foundMesh.geometry?.morphAttributes?.position) {
                            const morphCount = foundMesh.geometry.morphAttributes.position.length;
                            console.log(`Found ${morphCount} morph targets in geometry`);
                            // Initialize morphTargetInfluences if not present
                            if (!foundMesh.morphTargetInfluences || foundMesh.morphTargetInfluences.length !== morphCount) {
                                foundMesh.morphTargetInfluences = new Array(morphCount).fill(0);
                                console.log(`Initialized morphTargetInfluences array with ${morphCount} slots`);
                            }
                        } else {
                            console.warn('No morph attributes found in geometry');
                        }
                    }
                    
                    // Log detailed morph target info
                    if (foundMesh) {
                        console.log('\n=== Morph Target Debug Info ===');
                        console.log('Mesh name:', foundMesh.name);
                        console.log('morphTargetInfluences:', foundMesh.morphTargetInfluences?.length || 0);
                        console.log('geometry.morphAttributes:', {
                            position: foundMesh.geometry?.morphAttributes?.position?.length || 0,
                            normal: foundMesh.geometry?.morphAttributes?.normal?.length || 0
                        });
                        if (foundMesh.geometry?.morphAttributes?.position) {
                            console.log('\n=== FBX Morph Target Info ===');
                            console.log('All morph target names:');
                            const morphNames = [];
                            foundMesh.geometry.morphAttributes.position.forEach((attr, i) => {
                                const name = attr.name || `unnamed_${i}`;
                                morphNames.push(name);
                                console.log(`  [${i}]: "${name}"`);
                            });
                            console.log(`Total: ${foundMesh.geometry.morphAttributes.position.length} morph targets`);
                            console.log('\n📊 FBX Model Quality Check:');
                            const hasLeft = morphNames.some(n => n.toLowerCase().includes('left') || n.toLowerCase().includes('l'));
                            const hasRight = morphNames.some(n => n.toLowerCase().includes('right') || n.toLowerCase().includes('r'));
                            console.log(`  Left side blendshapes: ${hasLeft ? '✅' : '❌'}`);
                            console.log(`  Right side blendshapes: ${hasRight ? '✅' : '❌'}`);
                            console.log(`\n⚠️  Note: FBX uses index-based matching (CSV column order = morph target index)`);
                            console.log(`================================\n`);
                        } else {
                            console.log('\n⚠️  No morph attributes found in geometry\n');
                        }
                    }
                    
                    if (!foundMesh) {
                        console.error('No mesh found in FBX file');
                        console.log('All children:', fbx.children);
                        if (attemptIndex < fbxFiles.length - 1) {
                            attemptIndex++;
                            tryLoad(fbxFiles[attemptIndex]);
                            return;
                        }
                        reject(new Error('No mesh found in FBX file'));
                        return;
                    }
                    
                    // Load and apply texture to all meshes
                    const textureLoader = new THREE.TextureLoader();
                    textureLoader.load(
                        '/jake_jill_face_texture.png',
                        (texture) => {
                            console.log('✓ Texture loaded successfully');
                            
                            // Configure texture settings for proper alignment
                            // Try both flipY settings - FBX can vary
                            texture.flipY = true; // Most FBX files expect flipped Y
                            texture.wrapS = THREE.ClampToEdgeWrapping; // Don't repeat for face textures
                            texture.wrapT = THREE.ClampToEdgeWrapping;
                            texture.generateMipmaps = true;
                            texture.minFilter = THREE.LinearMipmapLinearFilter;
                            texture.magFilter = THREE.LinearFilter;
                            
                            // Store texture globally for easy console testing
                            window.faceTexture = texture;
                            
                            // Apply texture to all meshes in the FBX model
                            fbx.traverse((child) => {
                                if (child.isMesh) {
                                    // Debug UV coordinates
                                    if (child.geometry && child.geometry.attributes.uv) {
                                        const uvAttribute = child.geometry.attributes.uv;
                                        const uvArray = uvAttribute.array;
                                        let minU = Infinity, maxU = -Infinity;
                                        let minV = Infinity, maxV = -Infinity;
                                        
                                        for (let i = 0; i < uvArray.length; i += 2) {
                                            minU = Math.min(minU, uvArray[i]);
                                            maxU = Math.max(maxU, uvArray[i]);
                                            minV = Math.min(minV, uvArray[i + 1]);
                                            maxV = Math.max(maxV, uvArray[i + 1]);
                                        }
                                        
                                        console.log(`Mesh "${child.name}" UV range: U[${minU.toFixed(3)}, ${maxU.toFixed(3)}] V[${minV.toFixed(3)}, ${maxV.toFixed(3)}]`);
                                        
                                        // Check if UVs are outside normal 0-1 range (might indicate issue)
                                        if (minU < 0 || maxU > 1 || minV < 0 || maxV > 1) {
                                            console.warn(`⚠️  UV coordinates outside [0,1] range for "${child.name}" - this might cause alignment issues`);
                                        }
                                    } else {
                                        console.warn(`❌ Mesh "${child.name}" has no UV coordinates! Texture cannot be applied correctly.`);
                                    }
                                    
                                    // Use existing material if it exists (might have texture info from FBX)
                                    if (child.material) {
                                        // Check if material already has a texture
                                        const existingTexture = child.material.map;
                                        if (existingTexture) {
                                            console.log(`Mesh "${child.name}" already has a texture: ${existingTexture.image?.src || 'unknown'}`);
                                        }
                                        
                                        // Handle both single material and array of materials
                                        const materials = Array.isArray(child.material) ? child.material : [child.material];
                                        materials.forEach((mat) => {
                                            // Preserve existing material properties but update texture
                                            mat.map = texture;
                                            mat.needsUpdate = true;
                                            mat.side = THREE.DoubleSide;
                                            mat.morphTargets = true;
                                            mat.morphNormals = false;
                                            
                                            // Ensure proper color settings
                                            if (mat.color) {
                                                mat.color.setHex(0xffffff); // Use white to show full texture
                                            }
                                        });
                                        if (!Array.isArray(child.material)) {
                                            child.material = materials[0];
                                        }
                                        console.log(`✓ Applied texture to mesh: ${child.name}`);
                                    } else {
                                        // Create new material with texture
                                        child.material = new THREE.MeshStandardMaterial({ 
                                            map: texture,
                                            color: 0xffffff, // White to show full texture color
                                            side: THREE.DoubleSide,
                                            morphTargets: true,
                                            morphNormals: false
                                        });
                                        console.log(`✓ Created material with texture for mesh: ${child.name}`);
                                    }
                                }
                            });
                            
                            console.log('\n=== Texture Application Complete ===');
                            console.log('💡 Testing tips:');
                            console.log('   - If texture is upside down: window.faceTexture.flipY = false');
                            console.log('   - If texture is flipped horizontally: window.faceTexture.flipY = !window.faceTexture.flipY');
                            console.log('   - Check UV coordinate ranges above - they should be in [0,1] range');
                            console.log('   - If UVs are outside [0,1], the FBX model may need different UV mapping');
                            console.log('   - Try: window.testTextureFlip() to cycle through flip settings\n');
                            
                            // Helper function to test different texture flip settings
                            window.testTextureFlip = function() {
                                if (!window.faceTexture) {
                                    console.error('Texture not loaded yet');
                                    return;
                                }
                                const current = window.faceTexture.flipY;
                                window.faceTexture.flipY = !current;
                                window.faceTexture.needsUpdate = true;
                                console.log(`Texture flipY set to: ${!current}`);
                                console.log('If this looks better, update the code to use this setting');
                            };
                        },
                        undefined,
                        (error) => {
                            console.warn('Failed to load texture, using default material:', error);
                            // Fallback to default material without texture
                            applyDefaultMaterial(foundMesh);
                        }
                    );
                    
                    // Apply default material to foundMesh immediately (will be overridden when texture loads)
                    function applyDefaultMaterial(mesh) {
                        if (mesh && !mesh.material?.map) {
                            mesh.material = new THREE.MeshStandardMaterial({ 
                                color: 0xcccccc,
                                side: THREE.DoubleSide,
                                morphTargets: true,
                                morphNormals: false
                            });
                            console.log('Applied default material with morph targets enabled');
                        }
                    }
                    
                    // Ensure foundMesh has material (will be updated with texture when loaded)
                    if (!foundMesh.material) {
                        applyDefaultMaterial(foundMesh);
                    } else {
                        // Configure existing material
                        foundMesh.material.side = THREE.DoubleSide;
                        foundMesh.material.morphTargets = true;
                        foundMesh.material.morphNormals = false;
                        console.log('Material configured with morph targets');
                    }
                    
                    faceMesh = foundMesh;
                    scene.add(fbx);
                    
                    // Remove test sphere once model loads
                    const testSphere = scene.children.find(child => child.isMesh && child.material?.color?.getHex() === 0xff0000);
                    if (testSphere) {
                        scene.remove(testSphere);
                        console.log('✓ Test sphere removed');
                    }
                    
                    console.log('✓ FBX model added to scene');
                    console.log('Scene now contains:', scene.children.length, 'objects');
                    
                    // Center and scale the model
                    const box = new THREE.Box3().setFromObject(fbx);
                    const center = box.getCenter(new THREE.Vector3());
                    const size = box.getSize(new THREE.Vector3());
                    
                    console.log('Model bounding box:', {
                        center: { x: center.x.toFixed(2), y: center.y.toFixed(2), z: center.z.toFixed(2) },
                        size: { x: size.x.toFixed(2), y: size.y.toFixed(2), z: size.z.toFixed(2) }
                    });
                    
                    // Reset position first
                    fbx.position.set(0, 0, 0);
                    
                    // Center the model at origin, then move up slightly
                    fbx.position.set(-center.x, -center.y, -center.z);
                    
                    // Scale to reasonable size (typically face models are ~0.2-0.3 units)
                    const maxDimension = Math.max(size.x, size.y, size.z);
                    console.log(`Max dimension: ${maxDimension.toFixed(2)}`);
                    
                    let scale = 1.0;
                    if (maxDimension > 1.0) {
                        scale = 1.0 / maxDimension;
                    } else if (maxDimension < 0.1) {
                        scale = 1.0 / maxDimension;
                    }
                    
                    if (scale !== 1.0) {
                        fbx.scale.multiplyScalar(scale);
                        console.log(`Scaled model by ${scale.toFixed(2)}`);
                    }
                    
                    // Update bounding box after scaling
                    box.setFromObject(fbx);
                    const newCenter = box.getCenter(new THREE.Vector3());
                    console.log('Final model position:', {
                        x: fbx.position.x.toFixed(2),
                        y: fbx.position.y.toFixed(2),
                        z: fbx.position.z.toFixed(2)
                    });
                    console.log('Final bounding box center:', {
                        x: newCenter.x.toFixed(2),
                        y: newCenter.y.toFixed(2),
                        z: newCenter.z.toFixed(2)
                    });
                    
                    // Adjust camera to look at the model
                    camera.position.set(0, 0, 1.5);
                    camera.lookAt(newCenter);
                    controls.target.copy(newCenter);
                    controls.update();
                    
                    console.log('Camera positioned at:', {
                        x: camera.position.x.toFixed(2),
                        y: camera.position.y.toFixed(2),
                        z: camera.position.z.toFixed(2)
                    });
                    
                    resolve();
                },
                (progress) => {
                    const percent = (progress.loaded / progress.total) * 100;
                    console.log(`Loading FBX model: ${percent.toFixed(1)}%`);
                    updateStatus(`Loading model: ${percent.toFixed(0)}%`);
                },
                (error) => {
                    if (attemptIndex < fbxFiles.length - 1) {
                        attemptIndex++;
                        tryLoad(fbxFiles[attemptIndex]);
                    } else {
                        reject(new Error(`Failed to load FBX model: ${error.message}`));
                    }
                }
            );
        };
        
        tryLoad(fbxFiles[0]);
    });
}

/**
 * Initialize animation player
 */
function initAnimationPlayer() {
    if (!faceMesh) {
        console.warn('Cannot initialize animation player without face mesh');
        return;
    }
    animationPlayer = new AnimationPlayer();
    animationPlayer.initialize(faceMesh);
}

/**
 * Load and parse CSV files
 */
async function loadAnimationData() {
    try {
        updateStatus('Loading animation data...');
        
        // Load animation frames
        const animationFrames = await parseAnimationFrames('/animation_frames.csv');
        
        // Set animation frames if player exists
        if (animationPlayer) {
            animationPlayer.setAnimationFrames(animationFrames);
            
            // Optionally load emotion data
            const emotionFrames = await parseEmotionOutput('/a2f_smoothed_emotion_output.csv');
            if (emotionFrames) {
                animationPlayer.setEmotionFrames(emotionFrames);
            }
        } else {
            console.log(`Loaded ${animationFrames.length} animation frames (no face model to animate yet)`);
            // Log available blendshapes for user reference
            if (animationFrames.length > 0) {
                const blendshapes = Object.keys(animationFrames[0].weights);
                console.log('Required blendshapes in your model:', blendshapes);
            }
        }
        
        return true;
    } catch (error) {
        console.error('Failed to load animation data:', error);
        throw error;
    }
}

/**
 * Initialize audio sync
 */
async function initAudio() {
    audioSync = new AudioSync();
    
    // Set up callbacks
    audioSync.onTimeUpdate = (currentTime, duration) => {
        // Update animation (only if player exists)
        if (animationPlayer) {
            animationPlayer.update(currentTime);
        }
        
        // Update UI
        updateProgress(currentTime, duration);
    };
    
    audioSync.onEnded = () => {
        playBtn.disabled = false;
        pauseBtn.disabled = true;
        resetBtn.disabled = false;
    };
    
    try {
        await audioSync.load('/out.wav');
        updateStatus('Ready');
        enableControls();
        isInitialized = true;
        return true;
    } catch (error) {
        console.error('Failed to load audio:', error);
        updateStatus('Error loading audio', 'error');
        throw error;
    }
}

/**
 * Initialize UI controls
 */
function initUI() {
    playBtn = document.getElementById('play-btn');
    pauseBtn = document.getElementById('pause-btn');
    resetBtn = document.getElementById('reset-btn');
    progressBar = document.getElementById('progress-bar');
    progressFill = document.getElementById('progress-fill');
    timeDisplay = document.getElementById('time-display');
    statusDiv = document.getElementById('status');
    
    playBtn.addEventListener('click', handlePlay);
    pauseBtn.addEventListener('click', handlePause);
    resetBtn.addEventListener('click', handleReset);
    
    // Allow seeking by clicking on progress bar
    progressBar.addEventListener('click', (e) => {
        if (!audioSync || !audioSync.audio) return;
        
        const rect = progressBar.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const percent = clickX / rect.width;
        const newTime = percent * audioSync.getDuration();
        
        audioSync.audio.currentTime = newTime;
        animationPlayer.update(newTime);
        updateProgress(newTime, audioSync.getDuration());
    });
}

/**
 * Handle play button
 */
async function handlePlay() {
    if (!isInitialized) return;
    
    try {
        await audioSync.play();
        playBtn.disabled = true;
        pauseBtn.disabled = false;
        resetBtn.disabled = false;
        updateStatus('Playing');
    } catch (error) {
        console.error('Play error:', error);
        updateStatus('Error: ' + error.message, 'error');
    }
}

/**
 * Handle pause button
 */
function handlePause() {
    if (!isInitialized) return;
    
    audioSync.pause();
    playBtn.disabled = false;
    pauseBtn.disabled = true;
    updateStatus('Paused');
}

/**
 * Handle reset button
 */
function handleReset() {
    if (!isInitialized) return;
    
    audioSync.reset();
    animationPlayer.reset();
    playBtn.disabled = false;
    pauseBtn.disabled = true;
    updateProgress(0, audioSync.getDuration());
    updateStatus('Ready');
}

/**
 * Enable UI controls
 */
function enableControls() {
    playBtn.disabled = false;
    resetBtn.disabled = false;
    // pauseBtn stays disabled until play is clicked
}

/**
 * Update progress bar and time display
 */
function updateProgress(currentTime, duration) {
    const percent = duration > 0 ? (currentTime / duration) * 100 : 0;
    progressFill.style.width = `${percent}%`;
    
    const formatTime = (seconds) => {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };
    
    timeDisplay.textContent = `${formatTime(currentTime)} / ${formatTime(duration)}`;
}

/**
 * Update status message
 */
function updateStatus(message, type = 'loading') {
    statusDiv.textContent = message;
    statusDiv.className = `status-${type}`;
}

/**
 * Show model download instructions
 */
function showModelInstructions() {
    const instructions = document.getElementById('model-instructions');
    if (instructions) {
        instructions.classList.add('show');
        // Make status clickable to show instructions again
        statusDiv.style.cursor = 'pointer';
        statusDiv.addEventListener('click', () => {
            instructions.classList.add('show');
        });
    }
}

/**
 * Handle window resize
 */
function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

/**
 * Animation loop
 */
function animate() {
    requestAnimationFrame(animate);
    
    // Update controls
    controls.update();
    
    // Render
    renderer.render(scene, camera);
}

/**
 * Main initialization
 */
async function init() {
    try {
        // Initialize scene
        initScene();
        
        // Initialize UI
        initUI();
        
        // Load face model
        updateStatus('Loading 3D model...');
        try {
            await loadFaceModel();
        } catch (error) {
            console.error('Model loading error:', error);
            updateStatus('face.glb not found. Click for instructions.', 'error');
            showModelInstructions();
            // Continue loading other assets even if model fails
            // User can still test audio/CSV loading
        }
        
        // Initialize animation player (only if we have a mesh)
        if (faceMesh) {
            initAnimationPlayer();
        } else {
            console.warn('Skipping animation player initialization - no face mesh');
        }
        
        // Load animation data (always, so user can verify CSV is correct)
        await loadAnimationData();
        
        // If we have a mesh, set the animation frames on the player
        if (faceMesh && animationPlayer) {
            // Animation frames already set in loadAnimationData
            // Just log that we're ready
            console.log('Animation ready - face model loaded');
        }
        
        // Initialize audio
        await initAudio();
        
        // Start animation loop
        animate();
        
        console.log('Initialization complete!');
    } catch (error) {
        console.error('Initialization error:', error);
        updateStatus(`Error: ${error.message}`, 'error');
    }
}

// Start the application
init();

