package com.spct.repository; // Nama package repositori JPA

import com.spct.model.SlotCameraFrame; // Entitas frame kamera HP per-slot
import org.springframework.data.jpa.repository.JpaRepository; // Antarmuka JPA Repository
import org.springframework.data.jpa.repository.Query; // Anotasi kueri JPQL
import org.springframework.data.repository.query.Param; // Parameter JPQL
import org.springframework.stereotype.Repository; // Anotasi Repository Spring

import java.util.List; // Koleksi List

// Repositori akses tabel slot_camera_frame untuk berbagi rekaman kamera HP lintas laptop tim
@Repository
public interface SlotCameraFrameRepository extends JpaRepository<SlotCameraFrame, String>
{
    // Mengambil daftar ID slot yang frame-nya masih segar (tanpa mengunduh payload BYTEA gambar)
    @Query("SELECT f.idSlot FROM SlotCameraFrame f WHERE f.updatedAtMs >= :minUpdatedAt ORDER BY f.idSlot ASC")
    List<String> findActiveSlotIds(@Param("minUpdatedAt") Long minUpdatedAt);

    // Mengambil stempel waktu pembaruan terakhir satu slot secara ringan tanpa mengunduh BYTEA
    @Query("SELECT f.updatedAtMs FROM SlotCameraFrame f WHERE f.idSlot = :idSlot")
    Long findUpdatedAtMsByIdSlot(@Param("idSlot") String idSlot);
}
