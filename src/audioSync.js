/**
 * Audio Synchronization Module
 * 
 * Handles audio playback and time tracking for synchronization
 * with the animation frames.
 */

export class AudioSync {
    constructor() {
        this.audio = null;
        this.isPlaying = false;
        this.isPaused = false;
        this.duration = 0;
        this.currentTime = 0;
        
        // Callbacks
        this.onTimeUpdate = null;
        this.onPlay = null;
        this.onPause = null;
        this.onEnded = null;
        this.onLoaded = null;
        
        // Animation frame for smooth updates
        this.animationFrameId = null;
    }
    
    /**
     * Load audio file
     */
    async load(url) {
        return new Promise((resolve, reject) => {
            this.audio = new Audio(url);
            
            this.audio.addEventListener('loadedmetadata', () => {
                this.duration = this.audio.duration;
                console.log(`Audio loaded: ${this.duration.toFixed(2)}s`);
                if (this.onLoaded) this.onLoaded(this.duration);
                resolve();
            });
            
            this.audio.addEventListener('error', (e) => {
                reject(new Error(`Failed to load audio: ${e.message}`));
            });
            
            this.audio.addEventListener('ended', () => {
                this.isPlaying = false;
                this.isPaused = false;
                this.stopTimeTracking();
                if (this.onEnded) this.onEnded();
            });
            
            // Load the audio
            this.audio.load();
        });
    }
    
    /**
     * Start time tracking loop
     */
    startTimeTracking() {
        if (this.animationFrameId) return;
        
        const update = () => {
            if (this.audio && this.isPlaying && !this.audio.paused) {
                this.currentTime = this.audio.currentTime;
                if (this.onTimeUpdate) {
                    this.onTimeUpdate(this.currentTime, this.duration);
                }
            }
            this.animationFrameId = requestAnimationFrame(update);
        };
        
        this.animationFrameId = requestAnimationFrame(update);
    }
    
    /**
     * Stop time tracking loop
     */
    stopTimeTracking() {
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
    }
    
    /**
     * Play audio
     */
    async play() {
        if (!this.audio) {
            throw new Error('Audio not loaded');
        }
        
        try {
            await this.audio.play();
            this.isPlaying = true;
            this.isPaused = false;
            this.startTimeTracking();
            if (this.onPlay) this.onPlay();
        } catch (error) {
            throw new Error(`Failed to play audio: ${error.message}`);
        }
    }
    
    /**
     * Pause audio
     */
    pause() {
        if (!this.audio) return;
        
        this.audio.pause();
        this.isPlaying = false;
        this.isPaused = true;
        this.stopTimeTracking();
        if (this.onPause) this.onPause();
    }
    
    /**
     * Reset audio to start
     */
    reset() {
        if (!this.audio) return;
        
        this.audio.pause();
        this.audio.currentTime = 0;
        this.currentTime = 0;
        this.isPlaying = false;
        this.isPaused = false;
        this.stopTimeTracking();
        if (this.onPause) this.onPause();
    }
    
    /**
     * Get current playback time
     */
    getCurrentTime() {
        return this.audio ? this.audio.currentTime : 0;
    }
    
    /**
     * Get duration
     */
    getDuration() {
        return this.duration;
    }
    
    /**
     * Check if playing
     */
    getIsPlaying() {
        return this.isPlaying && !this.audio.paused;
    }
    
    /**
     * Cleanup
     */
    dispose() {
        this.stopTimeTracking();
        if (this.audio) {
            this.audio.pause();
            this.audio.src = '';
            this.audio = null;
        }
    }
}

