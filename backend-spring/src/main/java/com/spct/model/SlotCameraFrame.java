package com.spct.model; // Nama package model entitas JPA

import jakarta.persistence.*; // Anotasi persistensi Jakarta JPA

// Entitas penyimpan frame JPEG terbaru kamera HP per-slot di PostgreSQL bersama
// Memungkinkan seluruh laptop tim yang terhubung ke database sama melihat live feed kamera HP secara real-time
@Entity
@Table(name = "slot_camera_frame")
public class SlotCameraFrame
{
    @Id
    @Column(name = "id_slot", nullable = false, length = 20)
    private String idSlot;

    @Column(name = "jpeg_bytes", nullable = false, columnDefinition = "BYTEA")
    private byte[] jpegBytes;

    @Column(name = "updated_at_ms", nullable = false)
    private Long updatedAtMs;

    public SlotCameraFrame()
    {
    }

    public SlotCameraFrame(String idSlot, byte[] jpegBytes, Long updatedAtMs)
    {
        this.idSlot = idSlot;
        this.jpegBytes = jpegBytes;
        this.updatedAtMs = updatedAtMs;
    }

    public String getIdSlot()
    {
        return idSlot;
    }

    public void setIdSlot(String idSlot)
    {
        this.idSlot = idSlot;
    }

    public byte[] getJpegBytes()
    {
        return jpegBytes;
    }

    public void setJpegBytes(byte[] jpegBytes)
    {
        this.jpegBytes = jpegBytes;
    }

    public Long getUpdatedAtMs()
    {
        return updatedAtMs;
    }

    public void setUpdatedAtMs(Long updatedAtMs)
    {
        this.updatedAtMs = updatedAtMs;
    }
}
