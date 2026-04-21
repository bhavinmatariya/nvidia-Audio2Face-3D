/**
 * CSV Parser Module
 * 
 * Handles loading and parsing of CSV files from NVIDIA Audio2Face-3D:
 * - animation_frames.csv: ARKit blendshape weights per frame
 * - a2f_smoothed_emotion_output.csv: per-frame emotion intensities (optional)
 */

import Papa from 'papaparse';

/**
 * Parse animation frames CSV into structured data
 * Expected format: time_code, blendshape1, blendshape2, ...
 * Returns array of { time, weights: { blendshapeName: value } }
 */
export async function parseAnimationFrames(url) {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Failed to load animation_frames.csv: ${response.statusText}`);
        }
        
        const text = await response.text();
        
        return new Promise((resolve, reject) => {
            Papa.parse(text, {
                header: true,
                skipEmptyLines: true,
                transformHeader: (header) => header.trim(),
                transform: (value) => {
                    // Convert numeric strings to numbers, keep others as-is
                    const num = parseFloat(value);
                    return isNaN(num) ? value : num;
                },
                complete: (results) => {
                    if (results.errors.length > 0) {
                        console.warn('CSV parsing warnings:', results.errors);
                    }
                    
                    const frames = results.data.map((row) => {
                        const time = parseFloat(row.time_code) || 0;
                        const weights = {};
                        
                        // Copy all columns except time_code into weights object
                        Object.keys(row).forEach((key) => {
                            if (key !== 'time_code' && row[key] !== null && row[key] !== undefined) {
                                weights[key] = parseFloat(row[key]) || 0;
                            }
                        });
                        
                        return { time, weights };
                    });
                    
                    // Sort by time to ensure correct order
                    frames.sort((a, b) => a.time - b.time);
                    
                    console.log(`Parsed ${frames.length} animation frames`);
                    console.log('Available blendshapes:', Object.keys(frames[0]?.weights || {}));
                    
                    resolve(frames);
                },
                error: (error) => {
                    reject(new Error(`CSV parse error: ${error.message}`));
                }
            });
        });
    } catch (error) {
        throw new Error(`Failed to parse animation frames: ${error.message}`);
    }
}

/**
 * Parse emotion output CSV (optional)
 * Expected format: time_code, emotion1, emotion2, ...
 * Returns array of { time, emotions: { emotionName: intensity } }
 */
export async function parseEmotionOutput(url) {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            console.warn(`Emotion file not found or unavailable: ${url}`);
            return null;
        }
        
        const text = await response.text();
        
        return new Promise((resolve, reject) => {
            Papa.parse(text, {
                header: true,
                skipEmptyLines: true,
                transformHeader: (header) => header.trim(),
                transform: (value) => {
                    const num = parseFloat(value);
                    return isNaN(num) ? value : num;
                },
                complete: (results) => {
                    if (results.errors.length > 0) {
                        console.warn('Emotion CSV parsing warnings:', results.errors);
                    }
                    
                    const emotions = results.data.map((row) => {
                        const time = parseFloat(row.time_code) || 0;
                        const emotionData = {};
                        
                        Object.keys(row).forEach((key) => {
                            if (key !== 'time_code' && row[key] !== null && row[key] !== undefined) {
                                emotionData[key] = parseFloat(row[key]) || 0;
                            }
                        });
                        
                        return { time, emotions: emotionData };
                    });
                    
                    emotions.sort((a, b) => a.time - b.time);
                    
                    console.log(`Parsed ${emotions.length} emotion frames`);
                    if (emotions.length > 0) {
                        console.log('Available emotions:', Object.keys(emotions[0]?.emotions || {}));
                    }
                    
                    resolve(emotions);
                },
                error: (error) => {
                    // Don't reject, just return null if emotion file is optional
                    console.warn(`Emotion CSV parse error: ${error.message}`);
                    resolve(null);
                }
            });
        });
    } catch (error) {
        console.warn(`Failed to load emotion file: ${error.message}`);
        return null;
    }
}

/**
 * Find the frame closest to a given time
 * Uses binary search for efficiency
 */
export function findFrameAtTime(frames, targetTime) {
    if (!frames || frames.length === 0) return null;
    
    // If before first frame, return first frame
    if (targetTime <= frames[0].time) return frames[0];
    
    // If after last frame, return last frame
    if (targetTime >= frames[frames.length - 1].time) {
        return frames[frames.length - 1];
    }
    
    // Binary search for closest frame
    let left = 0;
    let right = frames.length - 1;
    
    while (left < right) {
        const mid = Math.floor((left + right) / 2);
        
        if (frames[mid].time < targetTime) {
            left = mid + 1;
        } else {
            right = mid;
        }
    }
    
    // Choose the frame with time closest to targetTime
    const frame1 = frames[left - 1];
    const frame2 = frames[left];
    
    if (Math.abs(frame1.time - targetTime) < Math.abs(frame2.time - targetTime)) {
        return frame1;
    }
    
    return frame2;
}

