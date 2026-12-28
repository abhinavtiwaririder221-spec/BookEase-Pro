import { useEffect, useMemo, useState } from 'react'
import emailjs from '@emailjs/browser'
import { supabase } from './supabase'
import './App.css'

const services = [
  { icon: '✂️', name: 'Hair Styling', desc: 'Professional cuts and styling', price: 45, duration: '45 min' },
  { icon: '💆', name: 'Facial Treatment', desc: 'Relax and refresh your skin', price: 65, duration: '60 min' },
  { icon: '💅', name: 'Manicure', desc: 'Beautiful nails, expert care', price: 35, duration: '30 min' },
  { icon: '🧖', name: 'Spa Therapy', desc: 'A peaceful wellness experience', price: 85, duration: '75 min' }
]

const timeSlots = [
  '10:00 AM',
  '11:00 AM',
  '12:00 PM',
  '02:00 PM',
  '03:00 PM',
  '04:00 PM'
]

// EmailJS configuration
const CUSTOMER_TEMPLATE_ID = import.meta.env.VITE_EMAILJS_TEMPLATE_ID
const ADMIN_TEMPLATE_ID =
  import.meta.env.VITE_EMAILJS_ADMIN_TEMPLATE_ID || 'template_9be8j7v'

function App() {
  // Booking form
  const [selected, setSelected] = useState(services[0])
  const [date, setDate] = useState('')
  const [time, setTime] = useState('10:00 AM')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [showSuccess, setShowSuccess] = useState(false)
  const [lastBooking, setLastBooking] = useState(null)
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [emailStatus, setEmailStatus] = useState('')

  // Admin login
  const [session, setSession] = useState(null)
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [adminLoading, setAdminLoading] = useState(false)
  const [adminError, setAdminError] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)

  // Dashboard
  const [bookings, setBookings] = useState([])
  const [dashboardLoading, setDashboardLoading] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('All Bookings')

  // Get current session
  useEffect(() => {
    let mounted = true

    async function getInitialSession() {
      const { data, error } = await supabase.auth.getSession()

      if (!mounted) return

      if (error) {
        setAdminError(error.message)
        return
      }

      setSession(data.session)
    }

    getInitialSession()

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        if (mounted) {
          setSession(newSession)
        }
      }
    )

    return () => {
      mounted = false
      authListener.subscription.unsubscribe()
    }
  }, [])

  // Verify admin and load bookings
  useEffect(() => {
    let active = true

    async function verifyAdminAndLoadBookings() {
      setIsAdmin(false)
      setBookings([])
      setAdminError('')

      if (!session) {
        setDashboardLoading(false)
        return
      }

      setDashboardLoading(true)

      try {
        const { data: admin, error: adminCheckError } = await supabase
          .from('admin_users')
          .select('user_id')
          .eq('user_id', session.user.id)
          .maybeSingle()

        if (adminCheckError) throw adminCheckError

        if (!admin) {
          setAdminError(
            'This account does not have admin access. Please login with your admin account.'
          )
          return
        }

        const { data, error: bookingsError } = await supabase
          .from('bookings')
          .select('*')
          .order('created_at', { ascending: false })

        if (bookingsError) throw bookingsError

        if (active) {
          setIsAdmin(true)
          setBookings(data || [])
        }
      } catch (error) {
        if (active) {
          setAdminError(error.message || 'Unable to load dashboard.')
        }
      } finally {
        if (active) {
          setDashboardLoading(false)
        }
      }
    }

    verifyAdminAndLoadBookings()

    return () => {
      active = false
    }
  }, [session])

  // Create booking and send TWO separate emails
  async function bookAppointment(e) {
    e.preventDefault()
    setErrorMessage('')
    setEmailStatus('')

    if (!date) {
      setErrorMessage('Please select an appointment date.')
      return
    }

    if (!name.trim() || !email.trim()) {
      setErrorMessage('Please enter your name and email.')
      return
    }

    if (
      !CUSTOMER_TEMPLATE_ID ||
      !import.meta.env.VITE_EMAILJS_SERVICE_ID ||
      !import.meta.env.VITE_EMAILJS_PUBLIC_KEY
    ) {
      setErrorMessage(
        'EmailJS configuration is incomplete. Please check your .env file.'
      )
      return
    }

    setLoading(true)

    const newBooking = {
      customer: name.trim(),
      email: email.trim(),
      service: selected.name,
      price: selected.price,
      booking_date: date,
      booking_time: time,
      status: 'Pending'
    }

    try {
      // 1. Save appointment in Supabase
      const { error } = await supabase
        .from('bookings')
        .insert([newBooking])

      if (error) throw error

      // Common email parameters
      const emailParams = {
        email: newBooking.email,
        customer_name: newBooking.customer,
        service_name: newBooking.service,
        booking_date: newBooking.booking_date,
        booking_time: newBooking.booking_time,
        price: String(newBooking.price)
      }

      let customerEmailSent = false
      let adminEmailSent = false

      // 2. Send customer confirmation email
      try {
        await emailjs.send(
          import.meta.env.VITE_EMAILJS_SERVICE_ID,
          CUSTOMER_TEMPLATE_ID,
          emailParams,
          import.meta.env.VITE_EMAILJS_PUBLIC_KEY
        )

        customerEmailSent = true
        console.log('Customer confirmation email sent.')
      } catch (emailError) {
        console.error('Customer email error:', emailError)
      }

      // 3. Send admin notification email
      try {
        await emailjs.send(
          import.meta.env.VITE_EMAILJS_SERVICE_ID,
          ADMIN_TEMPLATE_ID,
          emailParams,
          import.meta.env.VITE_EMAILJS_PUBLIC_KEY
        )

        adminEmailSent = true
        console.log('Admin notification email sent.')
      } catch (emailError) {
        console.error('Admin notification error:', emailError)
      }

      setEmailStatus(
        `Customer confirmation: ${customerEmailSent ? 'Sent ✓' : 'Failed'} | Admin notification: ${adminEmailSent ? 'Sent ✓' : 'Failed'}`
      )

      setLastBooking({
        ...newBooking,
        date: newBooking.booking_date,
        time: newBooking.booking_time
      })

      setShowSuccess(true)
      setName('')
      setEmail('')
      setDate('')
      setTime('10:00 AM')

    } catch (error) {
      console.error('Booking error:', error)

      if (error.code === '23505') {
        setErrorMessage(
          'Sorry! This time slot is already booked. Please choose another date or time.'
        )
      } else {
        setErrorMessage(
          error.message || 'Booking failed. Please try again.'
        )
      }
    } finally {
      setLoading(false)
    }
  }

  // Admin login
  async function adminLogin(e) {
    e.preventDefault()
    setAdminLoading(true)
    setAdminError('')

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: adminEmail.trim(),
        password: adminPassword
      })

      if (error) throw error

      setAdminPassword('')
    } catch (error) {
      setAdminError(error.message || 'Login failed.')
    } finally {
      setAdminLoading(false)
    }
  }

  // Admin logout
  async function adminLogout() {
    const { error } = await supabase.auth.signOut()

    if (error) {
      setAdminError(error.message)
      return
    }

    setIsAdmin(false)
    setBookings([])
    setAdminEmail('')
    setAdminPassword('')
    setSearchTerm('')
    setStatusFilter('All Bookings')
  }

  // Refresh dashboard
  async function loadBookings() {
    setDashboardLoading(true)
    setAdminError('')

    try {
      const { data, error } = await supabase
        .from('bookings')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) throw error

      setBookings(data || [])
    } catch (error) {
      setAdminError(error.message || 'Could not refresh bookings.')
    } finally {
      setDashboardLoading(false)
    }
  }

  // Update appointment status
  async function updateBookingStatus(id, status) {
    setAdminError('')

    try {
      const { error } = await supabase
        .from('bookings')
        .update({ status })
        .eq('id', id)

      if (error) throw error

      setBookings(previous =>
        previous.map(booking =>
          booking.id === id
            ? { ...booking, status }
            : booking
        )
      )
    } catch (error) {
      setAdminError(error.message || 'Unable to update status.')
    }
  }

  // Delete appointment
  async function deleteBooking(id) {
    const confirmed = window.confirm(
      'Are you sure you want to delete this appointment?'
    )

    if (!confirmed) return

    setAdminError('')

    try {
      const { error } = await supabase
        .from('bookings')
        .delete()
        .eq('id', id)

      if (error) throw error

      setBookings(previous =>
        previous.filter(booking => booking.id !== id)
      )
    } catch (error) {
      setAdminError(error.message || 'Unable to delete appointment.')
    }
  }

  // Dashboard calculations
  const pendingCount = bookings.filter(
    booking => booking.status === 'Pending'
  ).length

  const completedCount = bookings.filter(
    booking => booking.status === 'Completed'
  ).length

  const today = new Date()

  const todayString = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0')
  ].join('-')

  const todayCount = bookings.filter(
    booking => booking.booking_date === todayString
  ).length

  const totalRevenue = bookings
    .filter(booking => booking.status === 'Completed')
    .reduce(
      (total, booking) => total + Number(booking.price || 0),
      0
    )

  // Search and filter
  const filteredBookings = useMemo(() => {
    const search = searchTerm.trim().toLowerCase()

    return bookings.filter(booking => {
      const matchesSearch =
        !search ||
        booking.customer?.toLowerCase().includes(search) ||
        booking.email?.toLowerCase().includes(search) ||
        booking.service?.toLowerCase().includes(search)

      const matchesStatus =
        statusFilter === 'All Bookings' ||
        booking.status === statusFilter

      return matchesSearch && matchesStatus
    })
  }, [bookings, searchTerm, statusFilter])

  // Export CSV
  function exportBookings() {
    if (filteredBookings.length === 0) {
      alert('There are no appointments to export.')
      return
    }

    const headers = [
      'Customer',
      'Email',
      'Service',
      'Date',
      'Time',
      'Price',
      'Status'
    ]

    const rows = filteredBookings.map(booking => [
      booking.customer,
      booking.email,
      booking.service,
      booking.booking_date,
      booking.booking_time,
      booking.price,
      booking.status
    ])

    const csvValue = value =>
      `"${String(value ?? '').replace(/"/g, '""')}"`

    const csvContent = [
      headers.map(csvValue).join(','),
      ...rows.map(row => row.map(csvValue).join(','))
    ].join('\n')

    const blob = new Blob([csvContent], {
      type: 'text/csv;charset=utf-8;'
    })

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = 'BookEase-Appointments.csv'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)

    URL.revokeObjectURL(url)
  }
    return (
    <div className="app">

      {/* NAVBAR */}
      <nav className="navbar">
        <a href="#home" className="brand">
          BookEase<span>Pro.</span>
        </a>

        <div className="navlinks">
          <a href="#home">Home</a>
          <a href="#services">Services</a>
          <a href="#booking">Book Appointment</a>
          <a href="#admin">Admin</a>
        </div>

        <a className="nav-button" href="#booking">
          Book Now ↗
        </a>
      </nav>

      <main>

        {/* HERO */}
        <section className="hero" id="home">
          <div className="hero-content">
            <span className="eyebrow">
              ✦ YOUR TIME, YOUR EXPERIENCE
            </span>

            <h1>
              Make time for<br />
              <span>yourself.</span>
            </h1>

            <p>
              Discover a better way to relax, refresh and feel your best.
              Book your next appointment in just a few clicks.
            </p>

            <div className="hero-actions">
              <a href="#booking" className="primary-button">
                Book an Appointment ↗
              </a>

              <a href="#services" className="text-button">
                Explore Services ↓
              </a>
            </div>

            <div className="hero-note">
              <span>✦</span>
              Simple booking. Personal care. Beautiful experiences.
            </div>
          </div>

          <div className="hero-art">
            <div className="art-circle"></div>

            <div className="art-card">
              <span className="art-icon">✿</span>
              <span>YOUR MOMENT</span>
              <strong>
                Relax.<br />
                Refresh.<br />
                Repeat.
              </strong>
              <small>YOU DESERVE IT.</small>
            </div>

            <div className="floating-tag">
              ♡ Made for you
            </div>
          </div>
        </section>

        {/* INTRO */}
        <section className="intro">
          <span>THE BOOKEASE EXPERIENCE</span>

          <h2>
            A little time for you<br />
            goes a long way.
          </h2>

          <p>
            Choose a service, pick a time and leave the rest to us.
          </p>
        </section>

        {/* SERVICES */}
        <section className="services-section" id="services">
          <div className="section-heading">
            <div>
              <span>OUR SERVICES</span>
              <h2>Find your perfect moment.</h2>
            </div>

            <a href="#booking">Book your visit ↗</a>
          </div>

          <div className="service-grid">
            {services.map(service => (
              <button
                type="button"
                className={`service-card ${
                  selected.name === service.name ? 'selected' : ''
                }`}
                key={service.name}
                onClick={() => {
                  setSelected(service)
                  document.getElementById('booking')?.scrollIntoView({
                    behavior: 'smooth'
                  })
                }}
              >
                <span className="service-icon">
                  {service.icon}
                </span>

                <h3>{service.name}</h3>
                <p>{service.desc}</p>

                <div className="service-bottom">
                  <strong>${service.price}</strong>
                  <span>{service.duration}</span>
                </div>

                <span className="choose-label">
                  Select service ↗
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* BOOKING FORM */}
        <section className="booking-section" id="booking">
          <div className="booking-info">
            <span>YOUR NEXT VISIT</span>

            <h2>
              Let's make<br />
              it happen.
            </h2>

            <p>
              Choose your preferred service and appointment time.
              We'll take care of the details.
            </p>

            <div className="booking-perk">
              ✦ Easy online booking
            </div>

            <div className="booking-perk">
              ✦ Personalised experience
            </div>

            <div className="booking-perk">
              ✦ A moment just for you
            </div>
          </div>

          <form
            className="booking-form"
            onSubmit={bookAppointment}
          >
            <h3>Book an appointment</h3>
            <p>Fill in your details below.</p>

            <label>Select a service</label>

            <select
              value={selected.name}
              onChange={e =>
                setSelected(
                  services.find(
                    service => service.name === e.target.value
                  )
                )
              }
            >
              {services.map(service => (
                <option
                  key={service.name}
                  value={service.name}
                >
                  {service.name} — ${service.price}
                </option>
              ))}
            </select>

            <label>Your preferred date</label>

            <input
              type="date"
              required
              value={date}
              min={todayString}
              onChange={e => setDate(e.target.value)}
            />

            <label>Available time</label>

            <select
              value={time}
              onChange={e => setTime(e.target.value)}
            >
              {timeSlots.map(slot => (
                <option key={slot} value={slot}>
                  {slot}
                </option>
              ))}
            </select>

            <label>Your name</label>

            <input
              type="text"
              placeholder="Enter your full name"
              required
              value={name}
              onChange={e => setName(e.target.value)}
            />

            <label>Email address</label>

            <input
              type="email"
              placeholder="you@example.com"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
            />

            <div className="booking-total">
              <span>Estimated total</span>
              <strong>${selected.price}</strong>
            </div>

            {errorMessage && (
              <p
                role="alert"
                style={{ color: '#c0392b' }}
              >
                {errorMessage}
              </p>
            )}

            <button
              type="submit"
              className="submit-button"
              disabled={loading}
            >
              {loading
                ? 'Submitting...'
                : 'Request Appointment ↗'}
            </button>

            <small className="form-note">
              No payment is collected.
            </small>
          </form>
        </section>
                {/* ADMIN DASHBOARD */}
        <section className="admin-section" id="admin">
          <div className="admin-heading">
            <span>BUSINESS MANAGEMENT</span>
            <h2>Admin Dashboard</h2>
            <p>Manage your customer appointments.</p>
          </div>

          {/* ADMIN LOGIN */}
          {!session && (
            <form
              className="booking-form admin-login-form"
              onSubmit={adminLogin}
            >
              <h3>Admin Login</h3>
              <p>Login to manage your appointments.</p>

              <label>Email address</label>

              <input
                type="email"
                placeholder="Admin email"
                required
                value={adminEmail}
                onChange={e => setAdminEmail(e.target.value)}
              />

              <label>Password</label>

              <input
                type="password"
                placeholder="Admin password"
                required
                value={adminPassword}
                onChange={e => setAdminPassword(e.target.value)}
              />

              {adminError && (
                <p role="alert" style={{ color: '#c0392b' }}>
                  {adminError}
                </p>
              )}

              <button
                type="submit"
                className="submit-button"
                disabled={adminLoading}
              >
                {adminLoading
                  ? 'Logging in...'
                  : 'Login to Dashboard ↗'}
              </button>
            </form>
          )}

          {/* CHECKING ADMIN */}
          {session && !isAdmin && (
            <div className="admin-table">
              {dashboardLoading ? (
                <p>Checking admin access...</p>
              ) : (
                <>
                  <p role="alert">
                    {adminError || 'Checking your admin account...'}
                  </p>

                  <button
                    type="button"
                    className="submit-button"
                    onClick={adminLogout}
                  >
                    Logout
                  </button>
                </>
              )}
            </div>
          )}

          {/* ADMIN DASHBOARD CONTENT */}
          {session && isAdmin && (
            <>
              {dashboardLoading && bookings.length === 0 ? (
                <div className="admin-table">
                  <p>Loading appointments...</p>
                </div>
              ) : (
                <>
                  {/* STATISTICS */}
                  <div className="admin-stats">
                    <div className="admin-card">
                      <span>Total Appointments</span>
                      <h3>{bookings.length}</h3>
                    </div>

                    <div className="admin-card">
                      <span>Pending Appointments</span>
                      <h3>{pendingCount}</h3>
                    </div>

                    <div className="admin-card">
                      <span>Completed Appointments</span>
                      <h3>{completedCount}</h3>
                    </div>

                    <div className="admin-card">
                      <span>Today's Appointments</span>
                      <h3>{todayCount}</h3>
                    </div>

                    <div className="admin-card">
                      <span>Total Revenue</span>
                      <h3>${totalRevenue.toFixed(2)}</h3>
                    </div>
                  </div>

                  {/* APPOINTMENT TABLE */}
                  <div className="admin-table">
                    <div className="admin-toolbar">
                      <h3>Appointment Management</h3>

                      <div className="admin-toolbar-buttons">
                        <button
                          type="button"
                          className="submit-button"
                          onClick={loadBookings}
                          disabled={dashboardLoading}
                        >
                          {dashboardLoading
                            ? 'Refreshing...'
                            : 'Refresh ↻'}
                        </button>

                        <button
                          type="button"
                          className="submit-button export-button"
                          onClick={exportBookings}
                        >
                          Export CSV ↓
                        </button>
                      </div>
                    </div>

                    {adminError && (
                      <p role="alert" style={{ color: '#c0392b' }}>
                        {adminError}
                      </p>
                    )}

                    {/* SEARCH AND FILTER */}
                    <div className="admin-filters">
                      <input
                        type="search"
                        placeholder="Search customer, email or service..."
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                      />

                      <select
                        value={statusFilter}
                        onChange={e => setStatusFilter(e.target.value)}
                      >
                        <option value="All Bookings">
                          All Bookings
                        </option>
                        <option value="Pending">Pending</option>
                        <option value="Completed">Completed</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </div>

                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Customer</th>
                            <th>Email</th>
                            <th>Service</th>
                            <th>Date</th>
                            <th>Time</th>
                            <th>Price</th>
                            <th>Status</th>
                            <th>Action</th>
                          </tr>
                        </thead>

                        <tbody>
                          {filteredBookings.map(booking => (
                            <tr key={booking.id}>
                              <td>{booking.customer}</td>
                              <td>{booking.email}</td>
                              <td>{booking.service}</td>
                              <td>{booking.booking_date}</td>
                              <td>{booking.booking_time}</td>
                              <td>
                                ${Number(booking.price).toFixed(2)}
                              </td>

                              <td>
                                <select
                                  value={booking.status}
                                  onChange={e =>
                                    updateBookingStatus(
                                      booking.id,
                                      e.target.value
                                    )
                                  }
                                >
                                  <option value="Pending">
                                    Pending
                                  </option>
                                  <option value="Completed">
                                    Completed
                                  </option>
                                  <option value="Cancelled">
                                    Cancelled
                                  </option>
                                </select>
                              </td>

                              <td>
                                <button
                                  type="button"
                                  className="delete-button"
                                  onClick={() =>
                                    deleteBooking(booking.id)
                                  }
                                >
                                  Delete
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {filteredBookings.length === 0 && (
                      <p className="admin-empty">
                        No appointments match your search or filter.
                      </p>
                    )}

                    <button
                      type="button"
                      className="submit-button admin-logout-button"
                      onClick={adminLogout}
                    >
                      Logout
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </main>

      {/* BOOKING SUCCESS POPUP */}
      {showSuccess && lastBooking && (
        <div className="modal-overlay">
          <div className="success-modal">
            <div className="success-icon">✓</div>

            <h2>Appointment Booked!</h2>

            <p>
              Your appointment for{' '}
              <strong>{lastBooking.service}</strong> has been submitted.
            </p>

            <div className="booking-details">
              <p>
                <strong>Name:</strong> {lastBooking.customer}
              </p>

              <p>
                <strong>Email:</strong> {lastBooking.email}
              </p>

              <p>
                <strong>Date:</strong> {lastBooking.date}
              </p>

              <p>
                <strong>Time:</strong> {lastBooking.time}
              </p>

              <p>
                <strong>Total:</strong> ${lastBooking.price}
              </p>

              <p>
                <strong>Status:</strong> {lastBooking.status}
              </p>
            </div>

            <p>{emailStatus}</p>

            <div className="modal-buttons">
              <button
                type="button"
                onClick={() => {
                  setShowSuccess(false)
                  document.getElementById('services')?.scrollIntoView({
                    behavior: 'smooth'
                  })
                }}
              >
                Continue Browsing
              </button>

              <button
                type="button"
                onClick={() => setShowSuccess(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FOOTER */}
      <footer>
        <a href="#home" className="brand">
          BookEase<span>Pro.</span>
        </a>

        <p>Making every appointment a little more special.</p>

        <span>© 2026 BookEase Pro. All rights reserved.</span>
      </footer>
    </div>
  )
}

export default App